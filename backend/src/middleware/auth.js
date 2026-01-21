import { verifyAccessToken } from "../lib/tokens.js";
import { prisma } from "../db/prisma.js";

export function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const [, token] = header.split(" ");
  if (!token) {
    return res.status(401).json({ error: "Missing access token" });
  }

  Promise.resolve()
    .then(async () => {
      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive) {
        return res.status(401).json({ error: "User not active" });
      }
      req.user = { sub: user.id, role: user.role };
      return next();
    })
    .catch(() => res.status(401).json({ error: "Invalid access token" }));
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: "Forbidden" });
    }
    return next();
  };
}
