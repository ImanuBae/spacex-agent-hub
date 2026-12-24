import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signAccessToken, verifyAccessToken } from "@spacex/auth";
import { createApp } from "@spacex/http";
import { createReportingApp } from "./app.js";

describe("reporting authorization and source failure", () => {
  const servers: Server[] = [], branch = randomUUID(), other = randomUUID(), account = randomUUID(), course = randomUUID(), pack = randomUUID();
  const auth = { secret: randomUUID(), issuer: "test", audience: "test", identityUrl: "" };
  let base: string, fail = false, lastScope: { enrollments: { branchId: string }[]; center: boolean };
  const period = "?start=2026-11-01&end=2026-11-30&dataset=synthetic";
  async function listen(app: ReturnType<typeof createApp>) {
    const server = app.listen(0, "127.0.0.1"); servers.push(server);
    await new Promise<void>(resolve => server.once("listening", resolve));
    return "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  }
  async function token(role: "center_director" | "branch_director" | "student") {
    return signAccessToken({ id: account, role, branchIds: [branch] }, randomUUID(), auth);
  }
  beforeAll(async () => {
    auth.identityUrl = await listen(createApp("identity-fixture", app => {
      app.post("/api/v1/auth/introspect", async (req, res) => res.json({ data: await verifyAccessToken(req.get("authorization")!.slice(7), auth) }));
      app.post("/internal/iam/machine/token", (_req, res) => res.json({ data: { accessToken: "source-test" } }));
      app.get("/api/v1/learner-identities", (_req, res) => res.json({ data: [] }));
    }));
    const source = await listen(createApp("source-fixture", app => {
      app.get("/internal/reporting/course-source", (_req, res) => fail ? res.status(503).json({}) : res.json({ data: [branch, other].map(b => ({
        id: randomUUID(), branchId: b, learnerId: randomUUID(), courseId: course, classId: randomUUID(), packageId: pack,
        previewAt: "2026-11-01T00:00:00Z", orderedAt: "2026-11-02T00:00:00Z", confirmedAt: "2026-11-03T00:00:00Z", effectiveAt: "2026-11-03T00:00:00Z", journeyId: null, dataset: "synthetic",
      })) }));
    }));
    const payment = await listen(createApp("payment-fixture", app => app.get("/internal/reporting/course-source", (_req, res) => res.json({ data: [] }))));
    const catalog = await listen(createApp("catalog-fixture", app => {
      app.post("/internal/insights/source", (_req, res) => res.json({ data: { measuredSince: "2026-10-01T00:00:00Z", courses: [{ id: course, name: "Python" }],
        packages: [{ id: pack, courseId: course, name: "Gói" }], views: [], favorites: [], activities: [], measurable: [] } }));
      app.post("/internal/insights/study", (req, res) => { lastScope = req.body; res.json({ data: { scoped: true } }); });
      app.post("/internal/insights/suggest", (req, res) => { lastScope = req.body; res.json({ data: { saved: true } }); });
    }));
    base = await listen(createReportingApp({} as Pool, auth, { enrollment: source, payment, catalog, catalogSecret: randomUUID(), sourceClientId: randomUUID(), sourceClientSecret: randomUUID() }));
  });
  afterAll(() => { for (const server of servers) server.close(); });
  it("counts both branches for center and only authorized money/orders for a branch", async () => {
    const center = await fetch(base + "/api/v1/reports/courses" + period, { headers: { authorization: "Bearer " + await token("center_director") } });
    expect(center.status).toBe(200); expect((await center.json()).data.totals.confirmed).toBe(2);
    const restricted = await fetch(base + "/api/v1/reports/courses" + period, { headers: { authorization: "Bearer " + await token("branch_director") } });
    expect(restricted.status).toBe(200); expect((await restricted.json()).data.totals).toMatchObject({ confirmed: 1, views: null, favorites: null });
  });
  it("rejects another branch and student accounts", async () => {
    const forbidden = await fetch(base + "/api/v1/reports/study" + period + "&branchId=" + other, { headers: { authorization: "Bearer " + await token("branch_director") } });
    expect(forbidden.status).toBe(403);
    const student = await fetch(base + "/api/v1/reports/courses" + period, { headers: { authorization: "Bearer " + await token("student") } });
    expect(student.status).toBe(403);
  });
  it("passes only authorized enrollment links for study detail and admin proposals", async () => {
    const authorization = "Bearer " + await token("branch_director");
    expect((await fetch(base + "/api/v1/reports/study/" + account + period, { headers: { authorization } })).status).toBe(200);
    expect(lastScope.center).toBe(false); expect(lastScope.enrollments.every(e => e.branchId === branch)).toBe(true);
    expect((await fetch(base + "/api/v1/reports/study/" + account + "/suggest", { method: "POST", headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify({ filter: { start: "2026-11-01", end: "2026-11-30", dataset: "synthetic" }, version: 1, limit: 3 }) })).status).toBe(200);
    expect(lastScope.enrollments.every(e => e.branchId === branch)).toBe(true);
  });
  it("fails clearly when an authoritative source is unavailable", async () => {
    fail = true;
    try { expect((await fetch(base + "/api/v1/reports/courses" + period, { headers: { authorization: "Bearer " + await token("center_director") } })).status).toBe(503); }
    finally { fail = false; }
  });
});
