import express from "express";
import { prisma } from "../db/prisma.js";
import {
  createUser,
  updateUser,
  deactivateUser,
  getUserByEmail
} from "../services/userService.js";
import { logAudit } from "../services/auditService.js";
import { validate, zIdParam } from "../lib/validate.js";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler.js";
import bcrypt from "bcryptjs";
import { toCsv } from "../lib/csv.js";
import { enqueueEmail } from "../lib/queue.js";

const router = express.Router();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(["ADMIN", "USER"]).optional().or(z.literal("")).transform((v) => v || undefined),
  query: z.string().optional().or(z.literal("")).transform((v) => v || undefined),
  isActive: z.enum(["true", "false"]).optional().or(z.literal("")).transform((v) => (v ? v === "true" : undefined))
});

const createSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(["ADMIN", "USER"]).optional()
});

const updateSchema = z.object({
  email: z.string().email().optional(),
  role: z.enum(["ADMIN", "USER"]).optional(),
  isActive: z.boolean().optional()
});

const resetPasswordSchema = z.object({
  password: z.string().min(8)
});

router.get("/", asyncHandler(async (req, res) => {
  const { page, pageSize, role, query, isActive } = validate(listSchema, req.query || {});

  const where = {
    ...(role ? { role } : {}),
    ...(query ? { email: { contains: query, mode: "insensitive" } } : {}),
    ...(isActive !== undefined ? { isActive } : {})
  };

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true
      }
    })
  ]);

  return res.json({
    items,
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize)
  });
}));

router.get("/export", asyncHandler(async (req, res) => {
  const { role, query, isActive } = validate(listSchema, req.query || {});
  const where = {
    ...(role ? { role } : {}),
    ...(query ? { email: { contains: query, mode: "insensitive" } } : {}),
    ...(isActive !== undefined ? { isActive } : {})
  };

  const items = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 10000
  });

  const rows = items.map((user) => ({
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : "",
    createdAt: user.createdAt.toISOString()
  }));

  const csv = toCsv(rows, ["id", "email", "role", "isActive", "lastLoginAt", "createdAt"]);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"users.csv\"");
  return res.send(csv);
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
      memberships: {
        include: {
          org: { select: { id: true, name: true } }
        }
      }
    }
  });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user });
}));

router.post("/", asyncHandler(async (req, res) => {
  const { email, password, role } = validate(createSchema, req.body || {});
  const existing = await getUserByEmail(email);
  if (existing) {
    return res.status(409).json({ error: "Email already in use" });
  }

  const user = await createUser({ email, password, role: role || "USER" });
  await logAudit({
    actorId: req.user.sub,
    action: "USER_CREATED",
    targetId: user.id,
    metadata: { email: user.email, role: user.role }
  });
  await enqueueEmail({
    to: user.email,
    subject: "Welcome to SaaS Admin Dashboard",
    html: `<p>Your account is ready. Temporary password: <strong>${password}</strong></p>`
  });

  return res.status(201).json({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt
    }
  });
}));

router.post("/:id/reset-password", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  const { password } = validate(resetPasswordSchema, req.body || {});
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.update({
    where: { id },
    data: { passwordHash }
  });
  await logAudit({
    actorId: req.user.sub,
    action: "USER_PASSWORD_RESET",
    targetId: id
  });
  const target = await prisma.user.findUnique({ where: { id } });
  if (target) {
    await enqueueEmail({
      to: target.email,
      subject: "Password reset",
      html: `<p>Your password was reset by an admin. Temporary password: <strong>${password}</strong></p>`
    });
  }
  return res.json({ ok: true });
}));

router.put("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  const { email, role, isActive } = validate(updateSchema, req.body || {});
  if (email) {
    const existing = await getUserByEmail(email);
    if (existing && existing.id !== id) {
      return res.status(409).json({ error: "Email already in use" });
    }
  }
  const user = await updateUser(id, { email, role, isActive });

  await logAudit({
    actorId: req.user.sub,
    action: "USER_UPDATED",
    targetId: user.id,
    metadata: { email: user.email, role: user.role, isActive: user.isActive }
  });

  return res.json({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      updatedAt: user.updatedAt
    }
  });
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  if (id === req.user.sub) {
    return res.status(400).json({ error: "Cannot deactivate your own account" });
  }
  const user = await deactivateUser(id);
  await logAudit({
    actorId: req.user.sub,
    action: "USER_DELETED",
    targetId: user.id,
    metadata: { email: user.email }
  });

  return res.json({ ok: true });
}));

export default router;
