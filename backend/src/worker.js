import { Worker } from "bullmq";
import nodemailer from "nodemailer";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

if (!env.redisUrl) {
  logger.warn("REDIS_URL not set, worker not started");
  process.exit(0);
}

const transporter = nodemailer.createTransport({
  host: env.smtpHost,
  port: env.smtpPort,
  auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined
});

new Worker(
  "email",
  async (job) => {
    const { to, subject, html } = job.data;
    if (!env.smtpHost || !env.smtpFrom) {
      logger.warn("SMTP not configured, skipping email");
      return;
    }
    await transporter.sendMail({ from: env.smtpFrom, to, subject, html });
  },
  { connection: { url: env.redisUrl } }
);

logger.info("Email worker started");
