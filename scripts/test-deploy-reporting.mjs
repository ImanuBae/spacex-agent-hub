import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv } from "node:util";

const [file, project] = process.argv.slice(2);
assert(file && project && /^[a-z0-9][a-z0-9_-]*$/.test(project), "Usage: node scripts/test-deploy-reporting.mjs ENV_FILE COMPOSE_PROJECT");
const env = parseEnv(readFileSync(file, "utf8"));
const { origin, hostname } = new URL(env.PORTAL_ORIGIN);
assert(["localhost", "127.0.0.1", "[::1]"].includes(hostname) && env.DEMO_LOAD_STUDENTS === "true" && env.REPORTING_EVENTS_ENABLED === "true"
  && env.SEPAY_MB_ACCOUNT === "0000000000" && env.SEED_ADMIN_EMAIL?.endsWith(".test"), "Use the isolated checkout smoke stack");

const opts = ["compose", "--env-file", file, "-f", "compose.deploy.yml", "-p", project];
const exec = (service, ...args) => execFileSync("docker", [...opts, "exec", "-T", service, ...args], { encoding: "utf8", timeout: 30000 }).trim();
const sql = (db, query) => JSON.parse(exec("postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", db, "-c", query));
let jobs;
for (const deadline = Date.now() + 120000; Date.now() < deadline;) {
  jobs = sql("automation_bridge", `SELECT json_build_object('total',count(*),'done',count(*) FILTER(WHERE status='DONE')) FROM automation_jobs WHERE workflow_id='WF-11'`);
  if (jobs.total >= 3 && jobs.total === jobs.done) break;
  await delay(1000);
}
assert(jobs.total >= 3 && jobs.total === jobs.done, "WF-11 must process the checkout/payment outboxes");
const checkpoints = () => sql("reporting", `SELECT coalesce(json_agg(json_build_object('day',day,'eventId',event_id) ORDER BY day,event_id),'[]') FROM report_event_checkpoints`);
const daily = () => sql("reporting", `SELECT coalesce(json_agg(json_build_object('day',day,'branchId',branch_key,'confirmed',confirmed::text,
  'received',received::text,'refunded',refunded::text) ORDER BY day,branch_key),'[]') FROM report_daily`);
const events = checkpoints();
assert.equal(events.length, jobs.total);
const period = { start: events[0].day, end: events.at(-1).day };
const before = daily();

const source = `
const {period,event}=JSON.parse(process.argv[1]);
async function request(url,body,token){
  const response=await fetch(url,{method:body?'POST':'GET',headers:{...(body&&{'content-type':'application/json'}),...(token&&{authorization:'Bearer '+token})},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error(new URL(url).pathname+' '+response.status);
  return (await response.json()).data;
}
const token=async(audience,scope,clientId,clientSecret)=>(await request('http://identity:4002/internal/iam/machine/token',{audience,scopes:[scope],clientId,clientSecret,workflows:['WF-11'],ttlSeconds:60})).accessToken;
const rows=await Promise.all([['enrollment',4008],['payment',4009]].map(async ([audience,port])=>request('http://'+audience+':'+port+'/internal/reporting/source?'+new URLSearchParams(period),null,
  await token(audience,'reporting:source',process.env.REPORTING_SOURCE_CLIENT_ID,process.env.REPORTING_SOURCE_CLIENT_SECRET))));
const reportToken=()=>token('reporting','reporting:project','deploy-reporting',process.env.WORKER_REPORTING_SECRET);
const duplicate=await request('http://reporting:4011/internal/reporting/project',event,await reportToken());
await request('http://reporting:4011/internal/reporting/rebuild',period,await reportToken());
console.log(JSON.stringify({rows,duplicate:duplicate.duplicate}));
`;
const observed = JSON.parse(exec("identity", "node", "--input-type=module", "-e", source, JSON.stringify({ period, event: events[0] })));
assert.equal(observed.duplicate, true);
assert.deepEqual(checkpoints(), events);
assert.deepEqual(daily(), before);
const expected = new Map();
for (const { day, branchId, ...values } of observed.rows.flat()) {
  const branch = branchId ?? "unassigned", key = `${day}/${branch}`;
  expected.set(key, { day, branchId: branch, confirmed: "0", received: "0", refunded: "0", ...expected.get(key), ...values });
}
assert.deepEqual(before, [...expected.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, row]) => row));
const login = await fetch(origin + "/api/session/login", { method: "POST", headers: { origin, "content-type": "application/json" },
  body: JSON.stringify({ email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD }), signal: AbortSignal.timeout(12000) });
assert.equal(login.status, 200);
const cookie = login.headers.getSetCookie().map(value => value.split(";", 1)[0]).join("; ");
const report = await fetch(origin + "/api/v1/reports?" + new URLSearchParams(period), { headers: { cookie }, signal: AbortSignal.timeout(12000) });
assert.equal(report.status, 200);
const { data } = await report.json();
const total = (field, unassigned = false) => before.reduce((sum, row) => (row.branchId === "unassigned") === unassigned ? sum + BigInt(row[field]) : sum, 0n).toString();
assert.deepEqual([data.confirmed, data.received, data.refunded, data.unassignedReceived], [total("confirmed"), total("received"), total("refunded"), total("received", true)]);
const queueMs = sql("automation_bridge", `SELECT json_agg(ms ORDER BY created_at) FROM (
  SELECT j.created_at,round(extract(epoch FROM min(a.created_at)-j.created_at)*1000)::int AS ms
  FROM automation_jobs j JOIN automation_audit a ON a.job_id=j.id AND a.action='CLAIM'
  WHERE j.workflow_id='WF-11' GROUP BY j.id) claims`);
assert.equal(queueMs.length, jobs.total);
console.log(JSON.stringify({ jobs: jobs.total, checkpoints: events.length, confirmed: data.confirmed, received: data.received,
  refunded: data.refunded, unassignedReceived: data.unassignedReceived, queueMs, duplicate: true, rebuildMatched: true, portalMatched: true }, null, 2));
