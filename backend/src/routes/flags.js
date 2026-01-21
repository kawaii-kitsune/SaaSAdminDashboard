import express from "express";
import { prisma } from "../db/prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { validate } from "../lib/validate.js";
import { z } from "zod";
import { cacheSet } from "../lib/cache.js";

const router = express.Router();

const updateSchema = z.object({
  enabled: z.boolean()
});

router.get("/", asyncHandler(async (req, res) => {
  const flags = await prisma.featureFlag.findMany({ orderBy: { key: "asc" } });
  return res.json({ flags });
}));

router.put("/:key", asyncHandler(async (req, res) => {
  const { enabled } = validate(updateSchema, req.body || {});
  const flag = await prisma.featureFlag.update({
    where: { key: req.params.key },
    data: { enabled }
  });
  await cacheSet(`flag:${flag.key}`, String(flag.enabled), 60);
  return res.json({ flag });
}));

export default router;
