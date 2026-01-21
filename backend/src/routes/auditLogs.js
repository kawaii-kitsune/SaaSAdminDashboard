import express from "express";
import { prisma } from "../db/prisma.js";
import { validate } from "../lib/validate.js";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler.js";
import { toCsv } from "../lib/csv.js";

const router = express.Router();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  action: z
    .enum([
      "USER_CREATED",
      "USER_UPDATED",
      "USER_DELETED",
      "USER_PASSWORD_RESET",
      "USER_LOGIN",
      "USER_LOGOUT",
      "TOKEN_REFRESH",
      "ORG_CREATED",
      "ORG_UPDATED",
      "ORG_DELETED",
      "ORG_MEMBER_ADDED",
      "ORG_MEMBER_REMOVED"
    ])
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
  actorId: z.string().uuid().optional().or(z.literal("")).transform((v) => v || undefined)
});

router.get("/", asyncHandler(async (req, res) => {
  const { page, pageSize, action, actorId } = validate(listSchema, req.query || {});

  const where = {
    ...(action ? { action } : {}),
    ...(actorId ? { actorId } : {})
  };

  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        actor: { select: { id: true, email: true, role: true } }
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
  const { action, actorId } = validate(listSchema, req.query || {});
  const where = {
    ...(action ? { action } : {}),
    ...(actorId ? { actorId } : {})
  };

  const items = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 10000,
    include: { actor: { select: { email: true } } }
  });

  const rows = items.map((log) => ({
    id: log.id,
    action: log.action,
    actorEmail: log.actor?.email || "",
    targetId: log.targetId || "",
    createdAt: log.createdAt.toISOString(),
    metadata: log.metadata ? JSON.stringify(log.metadata) : ""
  }));

  const csv = toCsv(rows, ["id", "action", "actorEmail", "targetId", "createdAt", "metadata"]);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=\"audit-logs.csv\"");
  return res.send(csv);
}));

export default router;
