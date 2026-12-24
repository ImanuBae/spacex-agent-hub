import { afterEach, beforeEach, expect, it, vi } from "vitest";
const jar = vi.hoisted(() => ({ has: vi.fn(), get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("./server-session", async original => ({ ...await original<typeof import("./server-session")>(), authenticatedFetch: vi.fn(), gatewayFetch: vi.fn() }));
import { GET, POST } from "../app/api/interest/route";
import { authenticatedFetch, gatewayFetch } from "./server-session";

const accountId = "838b5055-126b-4474-a824-ba7bfc96e714", courseId = "938b5055-126b-4474-a824-ba7bfc96e714", packageId = "a38b5055-126b-4474-a824-ba7bfc96e714";
const view = { id: "b38b5055-126b-4474-a824-ba7bfc96e714", packageId, source: "home", visitor: null, session: null };
const request = (input: unknown, origin = "https://portal.test") => new Request("https://portal.test/api/interest", {
  method: "POST", headers: { origin, "content-type": "application/json", "user-agent": "browser" }, body: JSON.stringify(input),
});
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("CATALOG_LEARNING_SECRET", "local-test-secret-local-test-secret"); jar.has.mockReturnValue(true);
  vi.mocked(authenticatedFetch).mockResolvedValue(Response.json({ data: { id: accountId, role: "student", active: true } }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("requires exact origin before writing or checking identity", async () => {
  expect((await POST(request(view, "https://elsewhere.test"))).status).toBe(403);
  expect(authenticatedFetch).not.toHaveBeenCalled();
});
it("takes favorite ownership only from the authenticated student session", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ data: { active: true } })); vi.stubGlobal("fetch", send);
  expect((await POST(request({ kind: "favorite", courseId, active: true, accountId: "attacker" }))).status).toBe(200);
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({ accountId, courseId, active: true });
});
it("invites guests to log in before saving favorites", async () => {
  jar.has.mockReturnValue(false); const send = vi.fn(); vi.stubGlobal("fetch", send);
  expect((await GET()).status).toBe(401);
  expect((await POST(request({ kind: "favorite", courseId, active: true }))).status).toBe(401);
  expect(send).not.toHaveBeenCalled();
});
it("rechecks availability at the authoritative class source and keeps unconsented views anonymous", async () => {
  vi.mocked(gatewayFetch).mockResolvedValueOnce(Response.json({ data: { courseCode: "DEMO-PYTHON", packageId, sellable: true } }))
    .mockResolvedValueOnce(Response.json({ data: [{ availableSeats: 0 }] }));
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 204 })); vi.stubGlobal("fetch", send);
  expect((await POST(request(view))).status).toBe(204);
  expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({ accountId: null, availability: "full" });
});
it("rejects injected account and availability claims on public views", async () => {
  const send = vi.fn(); vi.stubGlobal("fetch", send);
  expect((await POST(request({ ...view, accountId, availability: "available" }))).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});
it("excludes staff views and reports analytics failures without altering course data", async () => {
  const send = vi.fn(); vi.stubGlobal("fetch", send);
  vi.mocked(authenticatedFetch).mockResolvedValue(Response.json({ data: { id: accountId, role: "center_director", active: true } }));
  expect((await POST(request(view))).status).toBe(204); expect(send).not.toHaveBeenCalled();
  vi.mocked(authenticatedFetch).mockResolvedValue(Response.json({ data: { id: accountId, role: "student", active: true } }));
  vi.mocked(gatewayFetch).mockResolvedValue(Response.json({ data: { courseCode: "OER-CODE", packageId, sellable: false } }));
  send.mockRejectedValue(new Error("offline")); expect((await POST(request(view))).status).toBe(503);
});
