import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, prisma, resetDb, seedAdmin } from "./helpers.js";

describe("auth", () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("bootstraps first admin", async () => {
    const res = await request(app)
      .post("/auth/bootstrap")
      .send({ email: "admin@company.com", password: "ChangeMe123!" });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("ADMIN");
  });

  it("logs in and refreshes", async () => {
    await seedAdmin();
    const agent = request.agent(app);
    const login = await agent
      .post("/auth/login")
      .send({ email: "admin@company.com", password: "ChangeMe123!" });

    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTruthy();

    const refresh = await agent.post("/auth/refresh");
    expect(refresh.status).toBe(200);
    expect(refresh.body.accessToken).toBeTruthy();
  });
});
