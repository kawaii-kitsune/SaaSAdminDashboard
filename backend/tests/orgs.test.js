import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, prisma, resetDb, seedAdmin, loginAdmin } from "./helpers.js";

async function seedUser() {
  return prisma.user.create({
    data: {
      email: "member@company.com",
      passwordHash: "$2a$12$Q9kZrZVZ7D1bZsT4gN1s7eZ8K0V8Aq8gK0x5hJZxgYw1x9Z4c7v0K",
      role: "USER"
    }
  });
}

describe("organizations", () => {
  beforeEach(async () => {
    await resetDb();
    await seedAdmin();
    await seedUser();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates org and adds member", async () => {
    const token = await loginAdmin();
    const create = await request(app)
      .post("/orgs")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Acme" });

    expect(create.status).toBe(201);

    const add = await request(app)
      .post(`/orgs/${create.body.org.id}/members`)
      .set("Authorization", `Bearer ${token}`)
      .send({ email: "member@company.com", role: "MEMBER" });

    expect(add.status).toBe(201);
    expect(add.body.member.user.email).toBe("member@company.com");
  });
});
