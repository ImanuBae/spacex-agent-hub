import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { loadLearners } from "../infra/deploy/load-learners.mjs";

const [envFile, project, ...options] = process.argv.slice(2);
assert(envFile && /^[a-z0-9][a-z0-9_-]*$/.test(project) && (options.length === 0 || options.join() === "--abuse"),
  "Usage: node scripts/test-login-50.mjs ENV_FILE COMPOSE_PROJECT [--abuse]");
const env = parseEnv(readFileSync(envFile, "utf8"));
const { origin, protocol, hostname } = new URL(env.PORTAL_ORIGIN);
assert.equal(env.PORTAL_ORIGIN, origin);
assert(protocol === "https:" || (protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname)), "Use HTTPS or HTTP loopback");
assert(env.DEMO_LOAD_STUDENTS === "true" && env.NOTIFICATION_OTP_ADAPTER === "synthetic", "Use the explicit synthetic load stack");

const commands = ["compose", "--env-file", envFile, "-f", "compose.deploy.yml", "-p", project];
const sql = (database, query) => execFileSync("docker", [...commands, "exec", "-T", "postgres", "psql",
  "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database, "-c", query], { encoding: "utf8", timeout: 30000 }).trim();
const all = [];
const otpCookies = /^(hub_otp_challenge|hub_otp_session)=/;
const authCookies = /^(hub_access|hub_refresh)=/;
const otpPath = "/api/student-session/";
async function request(stage, path, { body, cookies } = {}) {
  const start = performance.now();
  let result;
  try {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { ...(body && { origin, "content-type": "application/json" }), ...(cookies && { cookie: cookies.join("; ") }) },
      body: body && JSON.stringify(body),
    });
    const json = response.headers.get("content-type")?.includes("application/json");
    const data = json ? await response.json() : await response.text();
    result = { status: response.status, data, cookies: response.headers.getSetCookie().map(value => value.split(";", 1)[0]), retryAfter: response.headers.get("retry-after") };
  } catch { result = { status: "transportError" }; }
  all.push({ stage, status: result.status, ms: performance.now() - start, ...(result.data?.error?.code && { code: result.data.error.code }) });
  return result;
}
const challenge = result => result.cookies?.find(cookie => cookie.startsWith("hub_otp_challenge="))?.split("=")[1];
function codesFor(challenges) {
  const ids = challenges.filter(Boolean);
  if (!ids.length) return new Map();
  assert(ids.every(id => /^[a-f0-9-]{36}$/.test(id)));
  const query = `SELECT coalesce(json_agg(json_build_array(i.challenge_id,substring(m.body FROM '[0-9]{6}'))),'[]')
    FROM notification_intents i JOIN notification_mailbox m ON m.intent_id=i.id
    WHERE i.template='OTP' AND i.challenge_id IN (${ids.map(id => `'${id}'`).join(",")})`;
  return new Map(JSON.parse(sql("notification", query)));
}

if (options.includes("--abuse")) {
  assert(env.DEMO_STUDENT_EMAIL?.endsWith(".test"));
  const requestCode = () => request("otpRequest", otpPath + "request", { body: { email: env.DEMO_STUDENT_EMAIL } });
  let newest;
  for (let i = 0; i < 3; i++) {
    newest = await requestCode();
    assert.equal(newest.status, 200, "Start the abuse check after the earlier test student's OTP window has elapsed");
  }
  const limited = await requestCode();
  assert.equal(limited.status, 429);
  assert.equal(limited.data?.error?.code, "OTP_RATE_LIMIT");
  assert(Number(limited.retryAfter) > 60 && Number(limited.retryAfter) <= 900);
  const code = codesFor([challenge(newest)]).get(challenge(newest));
  assert.match(code, /^\d{6}$/);
  const cookies = newest.cookies.filter(cookie => otpCookies.test(cookie));
  const verify = (value, session) => request("otpVerify", otpPath + "verify", { body: { code: value }, cookies: session });
  assert.equal((await verify(code)).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await verify(code === "000000" ? "000001" : "000000", cookies)).status, 401);
  assert.equal((await verify(code, cookies)).status, 401);
  console.log(JSON.stringify({ otpRequestsAllowed: 3, fourthRequest: 429, retryAfterSeconds: Number(limited.retryAfter), wrongCodeAttempts: 5, validCodeAfterLockout: 401, missingBrowserSession: 401 }));
} else {
  const jobCount = () => Number(sql("automation_bridge", "SELECT count(*) FROM automation_jobs"));
  const jobsBefore = jobCount();
  const startedAt = new Date().toISOString(), wallStart = performance.now();
  const starts = await Promise.all(loadLearners.map(async learner => ({
    learner, start: performance.now(), otp: await request("otpRequest", otpPath + "request", { body: { email: learner.email } }),
  })));
  const codes = codesFor(starts.map(({ otp }) => challenge(otp)));
  const sessions = await Promise.all(starts.map(async ({ learner, start, otp }) => {
    const code = codes.get(challenge(otp));
    if (otp.status !== 200 || !code) return;
    const verified = await request("otpVerify", otpPath + "verify", { body: { code }, cookies: otp.cookies.filter(cookie => otpCookies.test(cookie)) });
    if (verified.status !== 200 || verified.data?.data?.id !== learner.id) return;
    const cookies = verified.cookies.filter(cookie => authCookies.test(cookie));
    if (cookies.length !== 2) return;
    const lesson = await request("lesson", "/api/student-library?course=DEMO-PYTHON&lesson=lists", { cookies });
    if (lesson.status !== 200 || !lesson.data?.data?.lessonIds?.includes("lists")) return;
    return { account: learner.id, duration: performance.now() - start };
  }));
  const successful = sessions.filter(Boolean), unique = new Set(successful.map(session => session.account)).size;
  function p95(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    return sorted.length ? Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]) : null;
  }
  const stages = Object.fromEntries(["otpRequest", "otpVerify", "lesson"].map(stage => {
    const samples = all.filter(row => row.stage === stage);
    const statuses = {};
    for (const { status, code } of samples) { const key = code ? `${status} ${code}` : status; statuses[key] = (statuses[key] ?? 0) + 1; }
    return [stage, { statuses, p95Ms: p95(samples.map(row => row.ms)) }];
  }));
  const wallMs = Math.round(performance.now() - wallStart);
  const n8nJobsCreated = jobCount() - jobsBefore;
  console.log(JSON.stringify({ startedAt, concurrentAccounts: loadLearners.length, successfulSessions: unique,
    http429: all.filter(row => row.status === 429).length, http5xx: all.filter(row => row.status >= 500).length,
    transportErrors: all.filter(row => row.status === "transportError").length, stages,
    successfulSessionP95Ms: p95(successful.map(session => session.duration)), wallMs, n8nJobsCreated,
  }, null, 2));
  if (unique !== loadLearners.length || n8nJobsCreated !== 0) process.exitCode = 1;
}
