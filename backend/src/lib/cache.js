import Redis from "ioredis";
import { env } from "../config/env.js";

const memoryCache = new Map();
const redis = env.redisUrl ? new Redis(env.redisUrl) : null;

export async function cacheGet(key) {
  if (redis) {
    return redis.get(key);
  }
  return memoryCache.get(key) || null;
}

export async function cacheSet(key, value, ttlSeconds) {
  if (redis) {
    if (ttlSeconds) {
      await redis.set(key, value, "EX", ttlSeconds);
    } else {
      await redis.set(key, value);
    }
    return;
  }
  memoryCache.set(key, value);
  if (ttlSeconds) {
    setTimeout(() => memoryCache.delete(key), ttlSeconds * 1000);
  }
}
