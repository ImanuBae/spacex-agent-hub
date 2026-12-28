import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createClassApp } from "./app.js";

const secret = "synthetic-seat-service-credential-test";
const scope = { classId: randomUUID(), branchId: randomUUID(), courseId: randomUUID(), packageId: randomUUID() };
const seat = { ...scope, learnerId: randomUUID(), holdId: randomUUID(), seatId: randomUUID() };
const result = { ...scope, position: 0, classRunId: randomUUID(), version: 7,
  selfPaced: false, status: "OPEN", holdStatus: "COMMITTED", readAt: new Date().toISOString() };

async function request(body: unknown, rows: unknown[], credential = secret, configured = secret) {
  const query = vi.fn().mockResolvedValue({ rows });
  const auth = { identityUrl: "http://127.0.0.1:1", issuer: "test", audience: "test", secret: randomUUID() };
  const server = createClassApp({ query } as unknown as Pool, auth, {
    classRunAuthoritySecret: "separate-class-run-credential-for-tests",
    lessonSeatSecret: configured, orgUrl: auth.identityUrl, catalogUrl: auth.identityUrl, demo: false, ttlSeconds: 1200,
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const response = await fetch("http://127.0.0.1:" + port + "/internal/classes/lesson-seat-authority", {
      method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-lesson-seat-secret": credential },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const raw = await response.text();
    for (const privateId of [seat.learnerId, seat.holdId, seat.seatId]) expect(raw).not.toContain(privateId);
    return { query, status: response.status, json: JSON.parse(raw) };
  } finally { server.close(); }
}
it("queries the exact committed seat and run in one statement without returning personal fields", async () => {
  const response = await request({ seats: [seat] }, [result]);
  expect(response.json).toEqual({ data: [result] });
  expect(response.query).toHaveBeenCalledTimes(1);
  const [sql, values] = response.query.mock.calls[0];
  expect(values).toHaveLength(1);
  expect(JSON.parse(values[0])).toEqual([seat]);
  for (const name of Object.keys(seat)) expect(sql).toContain("->>'" + name + "'");
  expect(sql).toContain("class_run_scope_valid IS TRUE");
  expect(sql).toContain("h.status = 'COMMITTED'");
  expect(sql).not.toMatch(/expires_at/);
});
it("rejects missing or shared credentials and wrong secrets before querying", async () => {
  for (const [configured, status] of [["", 503], ["separate-class-run-credential-for-tests", 503], [secret, 403]] as const) {
    const response = await request({ seats: [seat] }, [], "other", configured);
    expect(response.status).toBe(status);
    expect(response.query).not.toHaveBeenCalled();
  }
});
it("rejects duplicate, over-cap or extended requests", async () => {
  for (const seats of [[], [seat, seat], Array(101).fill(seat), [{ ...seat, classRunId: result.classRunId }]]) {
    const response = await request({ seats }, []);
    expect(response.status).toBe(400);
    expect(response.query).not.toHaveBeenCalled();
  }
});
it("distinguishes no proof from corrupt output", async () => {
  expect((await request({ seats: [seat] }, [])).json).toEqual({ data: [] });
  for (const rows of [[result, result], [{ ...result, position: 1 }], [{ ...result, learnerId: seat.learnerId }],
    [{ ...result, holdStatus: "HELD" }], [{ ...result, classId: randomUUID() }]]) {
    expect((await request({ seats: [seat] }, rows)).status).toBe(503);
  }
});
