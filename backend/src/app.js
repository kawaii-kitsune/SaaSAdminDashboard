import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { env } from "./config/env.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import auditRoutes from "./routes/auditLogs.js";
import orgRoutes from "./routes/orgs.js";
import analyticsRoutes from "./routes/analytics.js";
import flagsRoutes from "./routes/flags.js";
import { authRequired, requireRole } from "./middleware/auth.js";
import swaggerUi from "swagger-ui-express";
import fs from "fs";
import crypto from "crypto";
import { httpLogger } from "./lib/logger.js";
import { metricsHandler, metricsMiddleware } from "./lib/metrics.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({
    origin: env.frontendOrigin,
    credentials: true
  }));
  app.use((req, res, next) => {
    req.id = crypto.randomUUID();
    res.setHeader("X-Request-Id", req.id);
    next();
  });
  app.use(helmet());
  app.use(httpLogger);
  app.use(express.json());
  app.use(cookieParser());
  app.use(metricsMiddleware);

  app.get("/metrics", metricsHandler);

  app.get("/health", (req, res) => res.json({ ok: true }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    standardHeaders: true,
    legacyHeaders: false
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    keyGenerator: (req) => req.user?.sub || req.ip,
    standardHeaders: true,
    legacyHeaders: false
  });

  app.use("/auth", authLimiter, authRoutes);
  const v1 = express.Router();
  v1.use("/auth", authLimiter, authRoutes);
  v1.use("/users", authRequired, apiLimiter, requireRole("ADMIN"), userRoutes);
  v1.use("/audit-logs", authRequired, apiLimiter, requireRole("ADMIN"), auditRoutes);
  v1.use("/orgs", authRequired, apiLimiter, orgRoutes);
  v1.use("/analytics", authRequired, apiLimiter, requireRole("ADMIN"), analyticsRoutes);
  v1.use("/flags", authRequired, apiLimiter, requireRole("ADMIN"), flagsRoutes);

  app.use("/v1", v1);
  if (env.enableLegacyRoutes) {
    app.use("/", v1);
  }

  const openapi = JSON.parse(
    fs.readFileSync(new URL("../openapi.json", import.meta.url), "utf-8")
  );
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

  app.use((err, req, res, next) => {
    const status = err.status || 500;
    const payload = { error: err.message || "Server error" };
    if (err.issues) payload.issues = err.issues;
    if (status >= 500) console.error(err);
    res.status(status).json(payload);
  });

  return app;
}
