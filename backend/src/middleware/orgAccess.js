import { prisma } from "../db/prisma.js";

export async function ensureOrgMembership(req, orgId) {
  if (req.user.role === "ADMIN") return true;
  const membership = await prisma.membership.findUnique({
    where: { userId_orgId: { userId: req.user.sub, orgId } }
  });
  if (!membership) {
    const error = new Error("Forbidden");
    error.status = 403;
    throw error;
  }
  return true;
}

export async function ensureOrgRole(req, orgId, roles) {
  if (req.user.role === "ADMIN") return true;
  const membership = await prisma.membership.findUnique({
    where: { userId_orgId: { userId: req.user.sub, orgId } }
  });
  if (!membership || !roles.includes(membership.role)) {
    const error = new Error("Forbidden");
    error.status = 403;
    throw error;
  }
  return true;
}
