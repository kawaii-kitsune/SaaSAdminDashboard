import crypto from "crypto";
import { env } from "../config/env.js";

const CSRF_COOKIE = "csrfToken";

export function setCsrfCookie(res) {
  const token = crypto.randomUUID();
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: env.nodeEnv === "production",
    path: "/"
  });
  return token;
}

export function clearCsrfCookie(res) {
  res.clearCookie(CSRF_COOKIE, { path: "/" });
}

export function verifyCsrf(req) {
  if (env.nodeEnv === "test") return;
  const header = req.headers["x-csrf-token"];
  const cookie = req.cookies[CSRF_COOKIE];
  if (!header || !cookie || header !== cookie) {
    const error = new Error("Invalid CSRF token");
    error.status = 403;
    throw error;
  }
}
