import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, prisma, resetDb, seedAdmin, loginAdmin } from "./helpers.js";

describe("users", () => {
  beforeEach(async () => {
    await resetDb();
    await seedAdmin();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("rejects unauthenticated access", async () => {
    const res = await request(app).get("/users");
    expect(res.status).toBe(401);
  });

  it("allows admin to create and list users", async () => {
    const token = await loginAdmin();
    const create = await request(app)
      .post("/users")
      .set("Authorization", `Bearer ${token}`)
      .send({ email: "user@company.com", password: "Password123!", role: "USER" });

    expect(create.status).toBe(201);

    const list = await request(app)
      .get("/users?page=1&pageSize=10")
      .set("Authorization", `Bearer ${token}`);

    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);
  });

  it("exports users as CSV", async () => {
    const token = await loginAdmin();
    const res = await request(app)
      .get("/users/export")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
  });
});
