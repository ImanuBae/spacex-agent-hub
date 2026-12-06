import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";

const [envFile, project] = process.argv.slice(2);
assert(envFile && /^[a-z0-9][a-z0-9_-]*$/.test(project), "Usage: node scripts/test-deploy-checkout.mjs ENV_FILE COMPOSE_PROJECT");
const env = parseEnv(readFileSync(envFile, "utf8"));
const { origin, hostname } = new URL(env.PORTAL_ORIGIN);
assert(["localhost", "127.0.0.1", "[::1]"].includes(hostname) && env.EDGE_BIND === "127.0.0.1" && env.SEPAY_CALLBACK_ENABLED === "true"
  && env.PAYMENT_ADAPTER === "sepay" && env.SEPAY_MB_ACCOUNT === "0000000000" && env.NOTIFICATION_OTP_ADAPTER === "synthetic"
  && env.DEMO_LOAD_STUDENTS === "true" && env.SEPAY_WEBHOOK_SECRET?.length >= 32, "Use the isolated loopback edge with a fake account and synthetic mailbox");
assert.match(env.SEPAY_CALLBACK_PATH, /^\/[a-z0-9/_-]+$/);
const compose = ["compose", "--env-file", envFile, "-f", "compose.deploy.yml", "-p", project];
function sql(database, query) {
  return execFileSync("docker", [...compose, "exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", database, "-c", query], { encoding: "utf8", timeout: 20000 }).trim();
}
const root = "/api/v1/public-checkouts";
async function api(path, { status = 200, body, key, cookie } = {}) {
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { ...(body && { origin, "content-type": "application/json" }), ...(key && { "x-checkout-key": key }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const json = await response.json();
  assert.equal(response.status, status, `${path}: ${json.error?.code ?? "unexpected status"}`);
  return { ...json.data, value: json.data, cookies: response.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; ") };
}
async function until(read, label) {
  for (const deadline = Date.now() + 120000; Date.now() < deadline; ) {
    const result = await read();
    if (result) return result;
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
const offer = (await api("/api/v1/public-offers")).value.find(offer => offer.packageCode === "DEMO-PYTHON-8");
const cls = (await api(`${root}/classes/${offer.packageId}`)).value.find(cls => cls.code === "DEMO-PYTHON-ONLINE");
assert(cls?.availableSeats >= 2, "Seed a fresh demo class with at least two available seats");
const uuid = id => { assert.match(id, /^[a-f0-9-]{36}$/); return id; };
async function held() {
  const key = randomUUID(), email = `release-${randomUUID()}@example.test`;
  const { id } = await api(`${root}/preview`, { status: 201, key, body: { packageId: offer.packageId, classId: cls.id } });
  const person = { fullName: "DEMO · Demo deployment", email, phone: "0901234567" };
  for (let i = 0; i < 2; i++) await api(`${root}/${id}/confirm`, { status: 202, key, body: { accepted: true, person } });
  const current = () => api(`${root}/${id}`, { key });
  const payment = await until(async () => { const row = await current(); return row.status === "AWAITING_PAYMENT" && row.payment; }, "WF-05 hold and payment");
  const enrollment = uuid(sql("enrollment", `SELECT enrollment_id FROM self_registrations WHERE id='${uuid(id)}'`));
  assert.equal(sql("class_schedule", `SELECT status FROM holds WHERE enrollment_id='${enrollment}'`), "HELD");
  return { id, key, email, current, payment, enrollment };
}
async function callback(payment, amount, copies) {
  const id = randomInt(1, 2 ** 46);
  const body = JSON.stringify({ id, accountNumber: env.SEPAY_MB_ACCOUNT, transferType: "in", transferAmount: amount, code: payment.reference });
  const stamp = String(Math.floor(Date.now() / 1000));
  const signature = "sha256=" + createHmac("sha256", env.SEPAY_WEBHOOK_SECRET).update(stamp + "." + body).digest("hex");
  const send = value => fetch(origin + env.SEPAY_CALLBACK_PATH, { method: "POST", redirect: "error", signal: AbortSignal.timeout(12000), body,
    headers: { "content-type": "application/json", "x-sepay-timestamp": stamp, "x-sepay-signature": value } });
  assert.equal((await send("sha256=" + "0".repeat(64))).status, 401);
  for (let n = 0; n < copies; n++) {
    const response = await send(signature);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true });
  }
  assert.equal(sql("payment", `SELECT count(*) FROM payment_ledger WHERE transaction_id='${id}'`), "1");
}
const paid = await held();
await callback(paid.payment, paid.payment.amountDue, 2);
await until(async () => (await paid.current()).status === "CONFIRMED", "WF-06 confirmation");
assert.equal(sql("class_schedule", `SELECT status FROM holds WHERE enrollment_id='${paid.enrollment}'`), "COMMITTED");
const proof = { checkoutId: paid.id, browserKey: paid.key };
const pending = await api("/api/student-session/checkout-request", { body: proof });
const code = sql("notification", `SELECT substring(body FROM '[0-9]{6}') FROM notification_mailbox WHERE recipient='${paid.email}' ORDER BY created_at DESC LIMIT 1`);
assert.match(code, /^\d{6}$/);
const verified = await api("/api/student-session/checkout-verify", { body: { ...proof, code }, cookie: pending.cookies });
assert.equal(verified.verified, true);
const notice = await until(() => sql("notification", `SELECT id FROM notification_intents WHERE enrollment_id='${paid.enrollment}' AND template='ENROLLMENT_CONFIRMED' AND status='SENT'`), "WF-10 notification");
assert.equal(sql("notification", `SELECT count(*) FROM notification_portal_messages WHERE intent_id='${uuid(notice)}'`), "1");

const expired = await held();
for (const [database, table, column] of [["class_schedule", "holds", "enrollment_id"], ["enrollment", "enrollments", "id"], ["payment", "payment_requests", "enrollment_id"]]) {
  sql(database, `UPDATE ${table} SET expires_at=clock_timestamp()-interval '1 second' WHERE ${column}='${expired.enrollment}'`);
}
await until(async () => sql("enrollment", `SELECT status FROM enrollments WHERE id='${expired.enrollment}'`) === "EXPIRED", "WF-07 expiration");
const closed = await expired.current();
assert.equal(closed.status, "EXPIRED");
assert(!closed.payment?.qrImageUrl && !closed.payment?.qrImageDataUrl);
assert.match(sql("class_schedule", `SELECT status FROM holds WHERE enrollment_id='${expired.enrollment}'`), /^(EXPIRED|CANCELLED)$/);
await callback(expired.payment, expired.payment.amountDue - 1, 1);
await until(async () => (await expired.current()).status === "REVIEW", "late payment review");
const samples = await until(() => {
  const rows = JSON.parse(sql("automation_bridge", `SELECT coalesce(json_agg(sample),'[]') FROM (
    SELECT j.workflow_id, j.status, j.attempt, round(extract(epoch FROM min(a.created_at)-j.created_at)*1000)::int AS queue_ms
    FROM automation_jobs j JOIN automation_audit a ON a.job_id=j.id AND a.action='CLAIM'
    WHERE j.entity->>'id' IN ('${paid.enrollment}','${expired.enrollment}','${notice}')
    GROUP BY j.id ORDER BY j.workflow_id,j.created_at) sample`));
  return ["WF-05", "WF-06", "WF-07", "WF-10"].every(id => rows.some(row => row.workflow_id === id && row.status === "DONE")) && rows;
}, "four completed workflow types");
console.log(JSON.stringify({ duplicateSignedCallbacks: 2, ledgerPerCallback: 1, otpVerified: true, portalNotificationCount: 1, expired: closed.status, latePayment: "REVIEW", jobs: samples }, null, 2));
