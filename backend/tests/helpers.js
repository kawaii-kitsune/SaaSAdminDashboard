import "./testEnv.js";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import bcrypt from "bcryptjs";

export const prisma = new PrismaClient();
export const app = createApp();

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "Membership", "Organization", "RefreshToken", "FeatureFlag", "User" RESTART IDENTITY CASCADE'
  );
}

export async function seedAdmin() {
  const passwordHash = await bcrypt.hash("ChangeMe123!", 12);
  return prisma.user.create({
    data: {
      email: "admin@company.com",
      passwordHash,
      role: "ADMIN"
    }
  });
}

export async function loginAdmin() {
  const res = await request(app)
    .post("/auth/login")
    .send({ email: "admin@company.com", password: "ChangeMe123!" });
  return res.body.accessToken;
}
