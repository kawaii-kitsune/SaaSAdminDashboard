import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;

  const flags = [
    { key: "realtimeAudit", description: "Stream audit logs in real time", enabled: true },
    { key: "insightsDashboard", description: "Enable analytics insights page", enabled: true },
    { key: "csvExports", description: "Allow CSV exports", enabled: true }
  ];

  for (const flag of flags) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      update: { description: flag.description, enabled: flag.enabled },
      create: flag
    });
  }

  if (!email || !password) {
    console.log("Seed skipped: SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD not set");
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) {
    console.log("Seed skipped: admin already exists");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      passwordHash,
      role: "ADMIN"
    }
  });
  console.log("Seeded admin user");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
