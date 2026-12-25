import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, expect, it } from "vitest";
import { signAccessToken, verifyAccessToken, type AuthConfig } from "@spacex/auth";
import { createGatewayApp } from "./app.js";

const servers: Server[] = [];
afterAll(async () => { for (const server of servers) await new Promise<void>(resolve => server.close(() => resolve())); });
it("isolates OTP targets behind one Portal socket and keeps auth and actor limits", async () => {
  const config: AuthConfig = { secret: "gateway-test-secret-at-least-32-bytes", issuer: "gateway-test", audience: "gateway-test", identityUrl: "" };
  const identity = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/v1/auth/introspect") {
      const claims = await verifyAccessToken(req.headers.authorization!.slice(7), config);
      res.end(JSON.stringify({ data: claims }));
    } else res.end(JSON.stringify({ data: [] }));
  });
  servers.push(identity);
  await new Promise<void>(resolve => identity.listen(0, "127.0.0.1", resolve));
  config.identityUrl = `http://127.0.0.1:${(identity.address() as AddressInfo).port}`;
  const gateway = createGatewayApp(config, { catalog: config.identityUrl, org: config.identityUrl }).listen(0, "127.0.0.1");
  servers.push(gateway);
  await new Promise<void>(resolve => gateway.once("listening", resolve));
  const base = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;
  for (let i = 0; i < 61; i++) {
    const response = await fetch(`${base}/api/v1/auth/login`, { method: "POST", headers: { "x-forwarded-for": `192.0.2.${i}` } });
    expect(response.status).toBe(i < 60 ? 200 : 429); await response.text();
  }
  const otp = (action: string, body: object) => fetch(`${base}/api/v1/auth/${action}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  for (let i = 0; i < 65; i++) {
    const response = await otp("otp/request", { email: `learner-${i}@example.test` });
    expect(response.status).toBe(200); await response.text();
  }
  for (let i = 0; i < 10; i++) {
    const response = await otp("otp/request", { email: "Learner-0@example.test" });
    expect(response.status).toBe(i < 9 ? 200 : 429);
    if (i === 9) expect(response.headers.get("retry-after")).toBe("60");
    await response.text();
  }
  const verification = await otp("otp/verify", { challengeId: randomUUID() });
  expect(verification.status).toBe(200); await verification.text();
  const checkout = await otp("checkout-otp/request", { checkoutId: randomUUID() });
  expect(checkout.status).toBe(200); await checkout.text();
  const token = await signAccessToken({ id: randomUUID(), role: "center_director", branchIds: [] }, randomUUID(), config);
  for (let i = 0; i < 301; i++) {
    const response = await fetch(`${base}/api/v1/courses`, { headers: { authorization: `Bearer ${token}` } });
    expect(response.status).toBe(i < 300 ? 200 : 429); await response.text();
  }
  const other = await signAccessToken({ id: randomUUID(), role: "center_director", branchIds: [] }, randomUUID(), config);
  expect((await fetch(`${base}/api/v1/courses`, { headers: { authorization: `Bearer ${other}` } })).status).toBe(200);
}, 15000);

it("forwards only reviewed enrollment/payment routes with a live session and keeps internal commands private", async () => {
  const config: AuthConfig = { secret: "gateway-enrollment-secret-at-least-32-bytes", issuer: "enrollment-test", audience: "enrollment-test", identityUrl: "" };
  const upstream = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/v1/auth/introspect") {
      res.end(JSON.stringify({ data: await verifyAccessToken(req.headers.authorization!.slice(7), config) }));
    } else {
      const body: Buffer[] = []; for await (const chunk of req) body.push(chunk);
      res.end(JSON.stringify({ data: { path: req.url, key: req.headers["idempotency-key"], actor: req.headers["x-actor-id"], body: Buffer.concat(body).toString() } }));
    }
  });
  servers.push(upstream); await new Promise<void>(resolve => upstream.listen(0, "127.0.0.1", resolve));
  config.identityUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  const gateway = createGatewayApp(config, { catalog: config.identityUrl, org: config.identityUrl, enrollment: config.identityUrl, payment: config.identityUrl, classes: config.identityUrl, notification: config.identityUrl }).listen(0, "127.0.0.1");
  servers.push(gateway); await new Promise<void>(resolve => gateway.once("listening", resolve));
  const base = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;
  expect((await fetch(`${base}/api/v1/enrollments`)).status).toBe(401);
  for (const path of ["class-changes", "adjustments", "refunds", "waitlist", "notifications", "student/enrollments", "student/invoices", "learner-identities"]) {
    expect((await fetch(`${base}/api/v1/${path}`)).status).toBe(401);
  }
  for (const action of ["request", "verify"]) {
    expect((await fetch(`${base}/api/v1/auth/otp/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
    expect((await fetch(`${base}/api/v1/auth/otp/${action}`)).status).toBe(401);
  }
  const token = await signAccessToken({ id: randomUUID(), role: "admissions", branchIds: [randomUUID()] }, randomUUID(), config);
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": randomUUID(), "x-actor-id": randomUUID() };
  const result = await fetch(`${base}/api/v1/enrollment-confirmations/preview`, { method: "POST", headers, body: JSON.stringify({ learnerId: randomUUID() }) });
  expect(result.status).toBe(200);
  const forwarded = (await result.json()).data;
  expect(forwarded).toMatchObject({ path: "/api/v1/enrollment-confirmations/preview", key: headers["idempotency-key"] });
  expect(forwarded.actor).toBeUndefined();
  for (const path of ["enrollments", `enrollments/${randomUUID()}`, `enrollment-confirmations/${randomUUID()}`, `payment-requests/${randomUUID()}`, "class-changes", "adjustments", "refunds", "waitlist", "notifications", "student/enrollments", "student/invoices", "learner-identities"]) {
    expect((await fetch(`${base}/api/v1/${path}`, { headers })).status).toBe(200);
  }
  for (const path of ["/internal/classes/registration-eligibility", "/internal/classes/enrollments/commit", "/internal/notification/otp", "/internal/notification/intents/send", "/internal/enrollment/adjustments/execute", "/api/v1/payment-requests/webhook", `/api/v1/enrollments/${randomUUID()}/confirm`, "/api/v1/enrollment-confirmations/execute"]) {
    const response = await fetch(`${base}${path}`, { method: "POST", headers, body: "{}" });
    expect(response.status).toBe(404);
  }
});
