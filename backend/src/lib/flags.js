import { prisma } from "../db/prisma.js";
import { cacheGet, cacheSet } from "./cache.js";

export async function getFlag(key) {
  const cacheKey = `flag:${key}`;
  const cached = await cacheGet(cacheKey);
  if (cached !== null && cached !== undefined) {
    return cached === "true";
  }
  const flag = await prisma.featureFlag.findUnique({ where: { key } });
  const enabled = flag?.enabled ?? false;
  await cacheSet(cacheKey, String(enabled), 60);
  return enabled;
}
