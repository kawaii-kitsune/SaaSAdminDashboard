import express from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../db/prisma.js";
import { createUser, getUserByEmail } from "../services/userService.js";
import { logAudit } from "../services/auditService.js";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from "../lib/tokens.js";
import { durationToMs } from "../lib/time.js";
import { env } from "../config/env.js";
import { validate } from "../lib/validate.js";
import { z } from "zod";
import { authRequired } from "../middleware/auth.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { setCsrfCookie, clearCsrfCookie, verifyCsrf } from "../lib/csrf.js";

const router = express.Router();
const COOKIE_NAME = "refreshToken";
const refreshTtlMs = durationToMs(env.refreshTokenTtl, 7 * 24 * 60 * 60 * 1000);

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

function setRefreshCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.nodeEnv === "production",
    path: "/auth/refresh"
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: "/auth/refresh" });
}

router.post("/bootstrap", asyncHandler(async (req, res) => {
  const { email, password } = validate(credentialsSchema, req.body || {});
  const userCount = await prisma.user.count();
  if (userCount > 0) {
    return res.status(400).json({ error: "Bootstrap already completed" });
  }

  const user = await createUser({ email, password, role: "ADMIN" });
  await logAudit({ actorId: user.id, action: "USER_CREATED", targetId: user.id });
  return res.json({ user: { id: user.id, email: user.email, role: user.role } });
}));

router.post("/login", asyncHandler(async (req, res) => {
  const { email, password } = validate(credentialsSchema, req.body || {});

  const user = await getUserByEmail(email);
  if (!user || !user.isActive) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const accessToken = signAccessToken({ sub: user.id, role: user.role });
  const refreshToken = signRefreshToken({ sub: user.id });
  const refreshHash = hashToken(refreshToken);

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() }
  });

  await prisma.refreshToken.create({
    data: {
      tokenHash: refreshHash,
      userId: user.id,
      expiresAt: new Date(Date.now() + refreshTtlMs)
    }
  });

  await logAudit({ actorId: user.id, action: "USER_LOGIN", targetId: user.id });

  setRefreshCookie(res, refreshToken);
  setCsrfCookie(res);
  return res.json({
    accessToken,
    user: { id: user.id, email: user.email, role: user.role }
  });
}));

router.post("/refresh", asyncHandler(async (req, res) => {
  verifyCsrf(req);
  const token = req.cookies[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: "Missing refresh token" });
  }

  try {
    const payload = verifyRefreshToken(token);
    const tokenHash = hashToken(token);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored) {
      return res.status(401).json({ error: "Refresh token revoked" });
    }

    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "User not active" });
    }

    await prisma.refreshToken.delete({ where: { tokenHash } });

    const nextRefresh = signRefreshToken({ sub: user.id });
    const nextHash = hashToken(nextRefresh);
    await prisma.refreshToken.create({
      data: {
        tokenHash: nextHash,
        userId: user.id,
        expiresAt: new Date(Date.now() + refreshTtlMs)
      }
    });

    const accessToken = signAccessToken({ sub: user.id, role: user.role });
    await logAudit({ actorId: user.id, action: "TOKEN_REFRESH", targetId: user.id });

    setRefreshCookie(res, nextRefresh);
    setCsrfCookie(res);
    return res.json({ accessToken });
  } catch {
    return res.status(401).json({ error: "Invalid refresh token" });
  }
}));

router.post("/logout", asyncHandler(async (req, res) => {
  const token = req.cookies[COOKIE_NAME];
  if (token) {
    const tokenHash = hashToken(token);
    await prisma.refreshToken.deleteMany({ where: { tokenHash } });
    try {
      const payload = verifyRefreshToken(token);
      await logAudit({ actorId: payload.sub, action: "USER_LOGOUT", targetId: payload.sub });
    } catch {
      // ignore invalid refresh token on logout
    }
  }
  clearRefreshCookie(res);
  clearCsrfCookie(res);
  return res.json({ ok: true });
}));

router.get("/me", authRequired, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: { id: true, email: true, role: true, isActive: true, lastLoginAt: true }
  });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user });
}));

export default router;
