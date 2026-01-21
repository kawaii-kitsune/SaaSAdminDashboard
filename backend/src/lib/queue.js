import { Queue } from "bullmq";
import { env } from "../config/env.js";

let emailQueue = null;

if (env.redisUrl) {
  emailQueue = new Queue("email", { connection: { url: env.redisUrl } });
}

export async function enqueueEmail(payload) {
  if (!emailQueue) return false;
  await emailQueue.add("send", payload, { attempts: 3, backoff: { type: "exponential", delay: 500 } });
  return true;
}
