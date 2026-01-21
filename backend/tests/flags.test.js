import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, prisma, resetDb, seedAdmin, loginAdmin } from "./helpers.js";

async function seedFlag() {
  await prisma.featureFlag.create({
    data: { key: "testFlag", description: "Test", enabled: false }
  });
}

describe("feature flags", () => {
  beforeEach(async () => {
    await resetDb();
    await seedAdmin();
    await seedFlag();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("lists and updates flags", async () => {
    const token = await loginAdmin();
    const list = await request(app)
      .get("/flags")
      .set("Authorization", `Bearer ${token}`);

    expect(list.status).toBe(200);
    expect(list.body.flags.length).toBeGreaterThan(0);

    const update = await request(app)
      .put("/flags/testFlag")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: true });

    expect(update.status).toBe(200);
    expect(update.body.flag.enabled).toBe(true);
  });
});
