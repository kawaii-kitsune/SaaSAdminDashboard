import express from "express";
import { prisma } from "../db/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { validate } from "../lib/validate.js";
import { z } from "zod";
import { cacheGet, cacheSet } from "../lib/cache.js";

const router = express.Router();

const overviewSchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30)
});

function formatDay(date) {
  return date.toISOString().slice(0, 10);
}

router.get("/overview", asyncHandler(async (req, res) => {
  const { days } = validate(overviewSchema, req.query || {});
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const cacheKey = `analytics:overview:${days}`;
  const cached = await cacheGet(cacheKey);
  if (cached) {
    return res.json(JSON.parse(cached));
  }

  const logs = await prisma.auditLog.findMany({
    where: { createdAt: { gte: since } },
    select: { action: true, createdAt: true }
  });

  const actionCounts = {};
  const loginCountsByDay = {};

  for (const log of logs) {
    actionCounts[log.action] = (actionCounts[log.action] || 0) + 1;
    if (log.action === "USER_LOGIN") {
      const key = formatDay(log.createdAt);
      loginCountsByDay[key] = (loginCountsByDay[key] || 0) + 1;
    }
  }

  const dailyLogins = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = formatDay(day);
    dailyLogins.push({ date: key, count: loginCountsByDay[key] || 0 });
  }

  const payload = {
    totalEvents: logs.length,
    actionCounts,
    dailyLogins
  };
  await cacheSet(cacheKey, JSON.stringify(payload), 60);
  return res.json(payload);
}));

export default router;
