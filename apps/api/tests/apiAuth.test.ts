import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { signToken } from "../src/middleware/auth.js";

describe("REST API Auth & Contract Guards", () => {
  const app = createApp();

  it("GET /api/health returns ok contract", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /api/openapi.json serves documented API schema", async () => {
    const res = await request(app).get("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.0.3");
    expect(res.body.paths["/matches/{id}/simulate"]).toBeDefined();
  });

  it("rejects unauthenticated access to protected routes", async () => {
    const predRes = await request(app)
      .post("/api/matches/any-id/predictions")
      .send({ innings: 1, over: 1, bucket: "0-5" });
    expect(predRes.status).toBe(401);

    const chatRes = await request(app)
      .post("/api/matches/any-id/chat")
      .send({ text: "hello" });
    expect(chatRes.status).toBe(401);

    const simRes = await request(app)
      .post("/api/matches/any-id/simulate")
      .send({ action: "start" });
    expect(simRes.status).toBe(401);
  });

  it("forbids FAN role from accessing admin-only replay endpoint", async () => {
    const fanToken = signToken({
      id: "fan-1",
      email: "fan@example.com",
      name: "Fan User",
      role: "FAN",
    });

    const res = await request(app)
      .post("/api/matches/any-id/simulate")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ action: "start" });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("validates query filters and invalid signup payloads cleanly", async () => {
    const badStatus = await request(app).get("/api/matches?status=INVALID");
    expect(badStatus.status).toBe(400);

    const badSignup = await request(app)
      .post("/api/auth/signup")
      .send({ email: "not-an-email", password: "123", name: "A" });
    expect(badSignup.status).toBe(400);
  });
});
