import { beforeEach, afterEach, expect, it, vi } from "vitest";
const jar = vi.hoisted(() => ({ has: vi.fn(), get: vi.fn(), set: vi.fn(), delete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
import { GET } from "../app/api/session/[action]/route";
import { authenticatedFetch, checkOrigin, saveTokens } from "./server-session";

beforeEach(() => { vi.clearAllMocks(); jar.get.mockReset(); jar.has.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("requires exact configured origin for mutating requests", () => {
  vi.stubEnv("PORTAL_ORIGIN", "https://hub.example");
  expect(checkOrigin(new Request("https://hub.example/api/session/login", { headers: { origin: "https://other.example" } }))).toBe(false);
  expect(checkOrigin(new Request("https://hub.example/api/session/login"))).toBe(false);
  expect(checkOrigin(new Request("https://hub.example/api/session/login", { headers: { origin: "https://hub.example" } }))).toBe(true);
});
it("sets secure HttpOnly cookies in production", async () => {
  vi.stubEnv("NODE_ENV", "production");
  await saveTokens({ accessToken: "access", refreshToken: "refresh", expiresIn: 300, refreshExpiresIn: 28800, user: {} });
  expect(jar.set).toHaveBeenCalledWith("hub_access", "access", expect.objectContaining({ httpOnly: true, secure: true, sameSite: "strict", maxAge: 300 }));
});
it("does not forward anonymous requests or trust browser role claims", async () => {
  const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
  expect((await authenticatedFetch("/api/v1/courses")).status).toBe(401);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("allows a guest on public pages without clearing cookies or weakening the protected session check", async () => {
  const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
  const request = new Request("https://portal.test/api/session/current");
  const guest = await GET(request, { params: Promise.resolve({ action: "current" }) });
  expect(guest.status).toBe(200);
  expect(guest.headers.get("cache-control")).toBe("no-store");
  expect(await guest.json()).toEqual({ data: null });
  expect(jar.delete).not.toHaveBeenCalled();
  expect((await GET(request, { params: Promise.resolve({ action: "me" }) })).status).toBe(401);
  expect(fetchMock).not.toHaveBeenCalled();
});
it("renews a refresh-only session for the landing page without exposing the tokens", async () => {
  const user = { role: "student", active: true };
  jar.has.mockImplementation((name: string) => name === "hub_refresh");
  jar.get.mockImplementation((name: string) => name === "hub_refresh" ? { value: "old" } : undefined);
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ data: { accessToken: "new", refreshToken: "rotated", expiresIn: 300, refreshExpiresIn: 3600, user } }))
    .mockResolvedValueOnce(Response.json({ data: user })));
  const response = await GET(new Request("https://portal.test/api/session/current"), { params: Promise.resolve({ action: "current" }) });
  expect(await response.json()).toEqual({ data: user });
  expect(jar.set).toHaveBeenCalledWith("hub_refresh", "rotated", expect.objectContaining({ httpOnly: true }));
});
it("preserves forbidden responses without attempting a refresh", async () => {
  jar.get.mockImplementation((name: string) => name === "hub_access" ? { value: "token" } : undefined);
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: { code: "FORBIDDEN" } }, { status: 403 }));
  vi.stubGlobal("fetch", fetchMock);
  expect((await authenticatedFetch("/api/v1/courses")).status).toBe(403);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
