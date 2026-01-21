import express from "express";
import { prisma } from "../db/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { validate, zIdParam } from "../lib/validate.js";
import { z } from "zod";
import { logAudit } from "../services/auditService.js";
import { ensureOrgMembership, ensureOrgRole } from "../middleware/orgAccess.js";
import { toCsv } from "../lib/csv.js";

const router = express.Router();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  query: z.string().optional().or(z.literal("")).transform((v) => v || undefined)
});

const createSchema = z.object({
  name: z.string().min(2)
});

const updateSchema = z.object({
  name: z.string().min(2)
});

const addMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["OWNER", "ADMIN", "MEMBER"]).optional()
});

router.get("/", asyncHandler(async (req, res) => {
  const { page, pageSize, query } = validate(listSchema, req.query || {});

  const baseWhere = query
    ? { name: { contains: query, mode: "insensitive" } }
    : {};
  const where =
    req.user.role === "ADMIN"
      ? baseWhere
      : { ...baseWhere, members: { some: { userId: req.user.sub } } };

  const [total, items] = await Promise.all([
    prisma.organization.count({ where }),
    prisma.organization.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize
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

router.post("/", asyncHandler(async (req, res) => {
  const { name } = validate(createSchema, req.body || {});
  const org = await prisma.organization.create({
    data: {
      name,
      members: {
        create: {
          userId: req.user.sub,
          role: "OWNER"
        }
      }
    }
  });
  await logAudit({
    actorId: req.user.sub,
    action: "ORG_CREATED",
    targetId: org.id,
    metadata: { name: org.name }
  });
  return res.status(201).json({ org });
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  await ensureOrgMembership(req, id);
  const org = await prisma.organization.findUnique({
    where: { id },
    include: {
      members: {
        include: {
          user: { select: { id: true, email: true, role: true, isActive: true } }
        },
        orderBy: { createdAt: "desc" }
      }
    }
  });
  if (!org) return res.status(404).json({ error: "Organization not found" });
  return res.json({ org });
}));

router.get("/:id/members/export", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  await ensureOrgMembership(req, id);
  const members = await prisma.membership.findMany({
    where: { orgId: id },
    include: { user: { select: { id: true, email: true, role: true, isActive: true } } },
    orderBy: { createdAt: "desc" },
    take: 10000
  });

  const rows = members.map((member) => ({
    id: member.id,
    userId: member.user.id,
    email: member.user.email,
    appRole: member.user.role,
    orgRole: member.role,
    isActive: member.user.isActive,
    joinedAt: member.createdAt.toISOString()
  }));

  const csv = toCsv(rows, ["id", "userId", "email", "appRole", "orgRole", "isActive", "joinedAt"]);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"org-members.csv\"");
  return res.send(csv);
}));

router.put("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  await ensureOrgRole(req, id, ["OWNER", "ADMIN"]);
  const { name } = validate(updateSchema, req.body || {});
  const org = await prisma.organization.update({
    where: { id },
    data: { name }
  });
  await logAudit({
    actorId: req.user.sub,
    action: "ORG_UPDATED",
    targetId: org.id,
    metadata: { name: org.name }
  });
  return res.json({ org });
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  await ensureOrgRole(req, id, ["OWNER"]);
  await prisma.membership.deleteMany({ where: { orgId: id } });
  await prisma.organization.delete({ where: { id } });
  await logAudit({
    actorId: req.user.sub,
    action: "ORG_DELETED",
    targetId: id
  });
  return res.json({ ok: true });
}));

router.post("/:id/members", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, req.params || {});
  await ensureOrgRole(req, id, ["OWNER", "ADMIN"]);
  const { email, role } = validate(addMemberSchema, req.body || {});
  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) return res.status(404).json({ error: "Organization not found" });
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return res.status(404).json({ error: "User not found" });

  const member = await prisma.membership.upsert({
    where: { userId_orgId: { userId: user.id, orgId: id } },
    create: { userId: user.id, orgId: id, role: role || "MEMBER" },
    update: { role: role || "MEMBER" },
    include: {
      user: { select: { id: true, email: true, role: true, isActive: true } }
    }
  });

  await logAudit({
    actorId: req.user.sub,
    action: "ORG_MEMBER_ADDED",
    targetId: id,
    metadata: { userId: user.id, email: user.email, role: member.role }
  });

  return res.status(201).json({ member });
}));

router.delete("/:id/members/:memberId", asyncHandler(async (req, res) => {
  const { id } = validate(zIdParam, { id: req.params.id });
  const { memberId } = validate(zIdParam, { id: req.params.memberId });
  await ensureOrgRole(req, id, ["OWNER", "ADMIN"]);
  const member = await prisma.membership.findUnique({ where: { id: memberId } });
  if (!member || member.orgId !== id) {
    return res.status(404).json({ error: "Member not found" });
  }
  await prisma.membership.delete({ where: { id: memberId } });
  await logAudit({
    actorId: req.user.sub,
    action: "ORG_MEMBER_REMOVED",
    targetId: id,
    metadata: { userId: member.userId }
  });
  return res.json({ ok: true });
}));

export default router;
