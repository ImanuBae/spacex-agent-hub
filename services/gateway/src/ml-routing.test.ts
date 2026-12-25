import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signAccessToken, verifyAccessToken, type AuthConfig } from "@spacex/auth";
import { createGatewayApp } from "./app.js";

const auth: AuthConfig = {
  secret: "gateway-ml-routing-test-secret-32-bytes",
  issuer: "gateway-ml-test",
  audience: "gateway-ml-test",
  identityUrl: "",
};

let identityServer: Server;
let crmServer: Server;
let catalogServer: Server;
let gatewayServer: Server;
let gatewayUrl = "";
let studentToken = "";
let staffToken = "";
const crmHits: string[] = [];
const catalogHits: string[] = [];

async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  identityServer = createServer(async (req, res) => {
    try {
      const claims = await verifyAccessToken(req.headers.authorization?.slice(7) ?? "", auth);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: claims }));
    } catch {
      res.writeHead(401).end();
    }
  });
  auth.identityUrl = await listen(identityServer);

  crmServer = createServer((req, res) => {
    crmHits.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: { routed: "crm", method: req.method, path: req.url } }));
  });
  const crmUrl = await listen(crmServer);

  catalogServer = createServer((req, res) => {
    catalogHits.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: { routed: "catalog" } }));
  });
  const catalogUrl = await listen(catalogServer);

  gatewayServer = createGatewayApp(auth, {
    org: "http://127.0.0.1:1",
    catalog: catalogUrl,
    crm: crmUrl,
  }).listen(0, "127.0.0.1");
  await new Promise<void>(resolve => gatewayServer.once("listening", resolve));
  gatewayUrl = `http://127.0.0.1:${(gatewayServer.address() as AddressInfo).port}`;

  studentToken = await signAccessToken({ id: randomUUID(), role: "student", branchIds: [randomUUID()] }, randomUUID(), auth);
  staffToken = await signAccessToken({ id: randomUUID(), role: "admissions", branchIds: [randomUUID()] }, randomUUID(), auth);
});

afterAll(async () => {
  for (const s of [gatewayServer, catalogServer, crmServer, identityServer]) {
    await new Promise<void>(resolve => s.close(() => resolve()));
  }
});

describe("Gateway ML consent routing", () => {
  it("requires authentication on student and staff ML consent routes", async () => {
    expect((await fetch(`${gatewayUrl}/api/v1/student/ml-consents`)).status).toBe(401);
    expect((await fetch(`${gatewayUrl}/api/v1/student/ml-consents`, { method: "POST" })).status).toBe(401);
    expect((await fetch(`${gatewayUrl}/api/v1/crm/people/${randomUUID()}/ml-consents`)).status).toBe(401);
  });

  it("forwards GET/POST /api/v1/student/ml-consents and staff CRM consent routes to CRM", async () => {
    const getStudent = await fetch(`${gatewayUrl}/api/v1/student/ml-consents`, {
      headers: { authorization: `Bearer ${studentToken}` },
    });
    expect(getStudent.status).toBe(200);
    expect((await getStudent.json()).data.routed).toBe("crm");

    const postStudent = await fetch(`${gatewayUrl}/api/v1/student/ml-consents`, {
      method: "POST",
      headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(postStudent.status).toBe(200);
    expect((await postStudent.json()).data.routed).toBe("crm");

    const pid = randomUUID();
    const getStaff = await fetch(`${gatewayUrl}/api/v1/crm/people/${pid}/ml-consents`, {
      headers: { authorization: `Bearer ${staffToken}` },
    });
    expect(getStaff.status).toBe(200);
    expect(crmHits).toEqual([
      "GET /api/v1/student/ml-consents",
      "POST /api/v1/student/ml-consents",
      `GET /api/v1/crm/people/${pid}/ml-consents`,
    ]);
  });

  it("rejects unsupported DELETE on student ml-consents and preserves public catalog routes", async () => {
    const del = await fetch(`${gatewayUrl}/api/v1/student/ml-consents`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${studentToken}` },
    });
    expect(del.status).toBe(404);

    const pub = await fetch(`${gatewayUrl}/api/v1/public-offers`);
    expect(pub.status).toBe(200);
    expect(catalogHits).toEqual(["GET /api/v1/public-offers"]);
  });
});
