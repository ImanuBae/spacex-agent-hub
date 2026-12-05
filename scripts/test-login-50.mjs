import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

const envFile = process.argv[2] ?? ".local/deploy/deploy.env";
const { PORTAL_ORIGIN, SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: password } = parseEnv(await readFile(envFile, "utf8"));
const { origin, hostname } = new URL(PORTAL_ORIGIN);
assert.equal(PORTAL_ORIGIN, origin, "Set PORTAL_ORIGIN to an origin without a path");
assert(["localhost", "127.0.0.1", "[::1]"].includes(hostname) && email?.endsWith(".test") && password,
  "Use a loopback Portal and a seeded .test account");

async function measure(path, options) {
  const start = performance.now();
  try {
    const response = await fetch(`${origin}${path}`, { ...options, redirect: "error", signal: AbortSignal.timeout(20000) });
    const body = await response.json().catch(() => null);
    return { status: response.status, ms: performance.now() - start, body, cookies: response.headers.getSetCookie() };
  } catch {
    return { status: "transportError", ms: performance.now() - start };
  }
}

const count = 50;
const startedAt = new Date().toISOString(), wallStart = performance.now();
const pairs = await Promise.all(Array.from({ length: count }, async () => {
  const start = performance.now();
  const login = await measure("/api/session/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const cookies = login.cookies?.map(value => value.split(";", 1)[0]) ?? [];
  const access = cookies.find(value => value.startsWith("hub_access="));
  if (login.status !== 200 || !access || !cookies.some(value => value.startsWith("hub_refresh="))) return { login };
  const verification = await measure("/api/session/me", { headers: { cookie: cookies.join("; ") } });
  return { login, verification, duration: performance.now() - start,
    authenticated: verification.status === 200 && verification.body?.data?.email === email ? access : undefined };
}));

const login = pairs.map(pair => pair.login), verification = pairs.flatMap(pair => pair.verification ?? []);
const authenticated = pairs.filter(pair => pair.authenticated);
const unique = new Set(authenticated.map(pair => pair.authenticated)).size;
const statuses = results => Object.fromEntries([...new Set(results.map(result => result.status))]
  .map(status => [status, results.filter(result => result.status === status).length]));
function latency(samples) {
  const ordered = [...samples].sort((a, b) => a - b);
  if (!ordered.length) return null;
  const percentile = ratio => Math.round(ordered[Math.ceil(ratio * ordered.length) - 1]);
  return { min: percentile(1 / ordered.length), p50: percentile(0.5), p95: percentile(0.95), max: percentile(1) };
}
const requests = [...login, ...verification];
console.log(JSON.stringify({
  startedAt, concurrentSessions: count, successfulSessions: unique,
  http429: requests.filter(result => result.status === 429).length,
  http5xx: requests.filter(result => result.status >= 500).length,
  transportErrors: requests.filter(result => result.status === "transportError").length,
  status: { login: statuses(login), verification: statuses(verification) },
  latencyMs: { login: latency(login.map(result => result.ms)), verification: latency(verification.map(result => result.ms)),
    successfulSession: latency(authenticated.map(pair => pair.duration)), wall: Math.round(performance.now() - wallStart) },
}, null, 2));
if (unique !== count) process.exitCode = 1;
