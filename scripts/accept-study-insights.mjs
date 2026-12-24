// Synthetic local acceptance: node --import tsx scripts/accept-study-insights.mjs <new D: evidence folder> [--serve]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { createApp } from "@spacex/http";
import { messagingSchema } from "@spacex/messaging";
import { signAccessToken, verifyAccessToken } from "@spacex/auth";
import { registerEnrollmentInsights } from "../services/enrollment/src/insights.ts";
import { registerPaymentInsights } from "../services/payment/src/insights.ts";
import { createReportingApp } from "../services/reporting/src/app.ts";
import { createGatewayApp } from "../services/gateway/src/app.ts";

const url = new URL(process.env.STUDY_ACCEPTANCE_DATABASE_URL ?? ""), dir = resolve(process.argv[2] ?? "");
assert(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname.endsWith("_test"), "Use a new local database ending in _test");
assert(/^D:/i.test(dir), "Keep evidence on D:");
process.env.DATABASE_URL = url.href;
const { registerCatalogRoutes } = await import("../services/catalog/src/routes.ts");
const { pool: catalogPool } = await import("../services/catalog/src/db/client.ts");
await mkdir(dir, { recursive: true });
const pool = new pg.Pool({ connectionString: url.href });
assert.equal((await pool.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_name='courses'")).rows[0].n, 0, "Acceptance database must be empty");
for (const file of (await readdir("services/catalog/drizzle")).filter(f => f.endsWith(".sql")).sort())
  await pool.query(await readFile("services/catalog/drizzle/" + file, "utf8"));
for (const name of ["enrollment", "payment"]) await pool.query("CREATE SCHEMA " + name);
const ordersPool = new pg.Pool({ connectionString: url.href, options: "-c search_path=enrollment,public" });
const moneyPool = new pg.Pool({ connectionString: url.href, options: "-c search_path=payment,public" });
for (const [name, db, files] of [["enrollment", ordersPool, ["0001.sql", "0002_adjustments.sql", "0004_self_registration.sql", "0005_interest.sql"]], ["payment", moneyPool, ["0001.sql", "0002_adjustments.sql"]]]) {
  for (const f of files) {
    await db.query(await readFile(`services/${name}/migrations/${f}`, "utf8"));
    if (f === "0001.sql") await db.query(messagingSchema);
  }
}
const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const shift = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const start = shift(today, -29), yesterday = shift(today, -1), at = (n, hour = "10") => shift(start, n) + "T" + hour + ":00:00+07:00";
const branch = randomUUID(), otherBranch = randomUUID(), classId = randomUUID(), courseId = randomUUID(), packs = [randomUUID(), randomUUID()];
const students = Array.from({ length: 800 }, () => randomUUID()), learners = Array.from({ length: 100 }, () => randomUUID());
const identities = students.slice(0, 10).map((accountId, i) => ({ accountId, learnerId: learners[i], branchId: branch, name: ["An", "Bình", "Chi", "Dũng", "Giang", "Hà", "Khánh", "Linh", "Minh", "Ngọc"][i] + " · Mô phỏng" }));
const lessons = Array.from({ length: 17 }, (_, i) => ({ id: randomUUID(), title: "Bài thực hành " + (i + 1), published: true, skills: ["python.csv"], body: "Nội dung mô phỏng nghiệm thu.", materials: [] }));
await pool.query("INSERT INTO courses(id,code,name,goal,level,delivery_modes,price_vnd,status) VALUES($1,'DEMO-PYTHON','Python · Lộ trình cá nhân','Tự học Python theo nhịp đã chọn','beginner','{online}',100000,'active')", [courseId]);
for (let i = 0; i < 2; i++) await pool.query("INSERT INTO course_packages(id,course_id,code,name,session_count,price_vnd,status) VALUES($1,$2,$3,$4,12,100000,'active')", [packs[i], courseId, "SYNTHETIC-" + i, i ? "Python cuối tuần" : "Python buổi tối"]);
await pool.query("INSERT INTO course_curricula(course_id,published_version,published_modules) VALUES($1,1,$2)", [courseId, JSON.stringify([{ id: randomUUID(), title: "Thực hành", published: true, lessons }])]);
await pool.query("UPDATE study_curricula SET published_at=$1", [at(-2)]);
await pool.query("UPDATE interest_started SET started_at=$1", [at(-2)]);
const viewRows = [];
for (let i = 0; i < students.length; i++) for (let j = 0; j < (i < 550 ? 1 : i < 750 ? 2 : 5); j++) viewRows.push({
  id: randomUUID(), course: courseId, package: packs[j % 2], account: students[i], visitor: students[i], session: randomUUID(), source: "home", availability: i < 500 ? "available" : "full", at: at(1 + j),
});
await pool.query(`INSERT INTO interest_views(id,course_id,package_id,account_id,visitor_id,session_id,source,availability,occurred_at,dataset)
  SELECT id,course,package,account,visitor,session,source,availability,at,'synthetic' FROM jsonb_to_recordset($1) AS v(id uuid,course uuid,package uuid,account uuid,visitor uuid,session uuid,source text,availability text,at timestamptz)`, [JSON.stringify(viewRows)]);
for (let i = 0; i < 130; i++) {
  await pool.query("INSERT INTO favorite_events(account_id,course_id,active,occurred_at,dataset) VALUES($1,$2,true,$3,'synthetic')", [students[i], courseId, at(i < 100 ? -1 : 5)]);
  await pool.query("INSERT INTO course_favorites(account_id,course_id,active,dataset) VALUES($1,$2,$3,'synthetic')", [students[i], courseId, i >= 10]);
  if (i < 10) await pool.query("INSERT INTO favorite_events(account_id,course_id,active,occurred_at,dataset) VALUES($1,$2,false,$3,'synthetic')", [students[i], courseId, at(6)]);
}
const enrollmentIds = [];
for (let i = 0; i < 100; i++) {
  const id = randomUUID(), confirmation = randomUUID(), snapshot = { learnerId: learners[i], packageId: packs[0], classId, selfRegistration: true,
    className: "Python buổi tối · Mô phỏng", packageName: "Python buổi tối", termsVersion: "DEMO-N8N05-2026-11-14-v1", amountDue: 100000, quote: { courseId, priceVnd: 100000, sessionCount: 12 } };
  enrollmentIds.push(id);
  await ordersPool.query("INSERT INTO self_registrations(id,enrollment_id,browser_key_hash,event_id,offer,created_at) VALUES($1,$2,$3,$4,$5,$6)", [confirmation, id, "synthetic-" + id, randomUUID(), { cls: { id: classId, branchId: branch, name: "Python buổi tối" }, packageId: packs[0], quote: { courseId }, termsVersion: snapshot.termsVersion, journeyId: viewRows[i].id }, at(2)]);
  if (i >= 60) continue;
  await ordersPool.query("INSERT INTO confirmations(id,enrollment_id,actor_id,session_id,branch_id,snapshot,payload,operation_key,event_id,status,created_at) VALUES($1,$2,$3,$4,$5,$6,'{}',$7,$8,'CONSUMED',$9)", [confirmation, id, students[i], randomUUID(), branch, snapshot, randomUUID(), randomUUID(), at(2)]);
  await ordersPool.query("INSERT INTO enrollments(id,confirmation_id,actor_id,branch_id,learner_id,class_id,snapshot,status,correlation_id,created_at) VALUES($1::uuid,$2,$3,$4,$5,$6,$7,$8,$1::text,$9)", [id, confirmation, students[i], branch, learners[i], classId, snapshot, i < 45 ? "CONFIRMED" : "HELD", at(3)]);
  if (i >= 45) continue;
  await ordersPool.query("INSERT INTO event_outbox(id,event) VALUES($1,$2)", [randomUUID(), { type: "enrollment.confirmed", entityId: id, occurredAt: at(4) }]);
  const paymentId = randomUUID(), ledgerId = randomUUID();
  await moneyPool.query("INSERT INTO payment_requests(id,enrollment_id,branch_id,snapshot,amount_due,reference,status,expires_at,operation_key) VALUES($1,$2,$3,$4,100000,$5,'SETTLED',$6,$5)", [paymentId, id, branch, snapshot, "SYNTHETIC-" + id, at(5)]);
  await moneyPool.query("INSERT INTO payment_ledger(id,provider,account,transaction_id,payload,amount,reference,payment_id,received_at) VALUES($1,'SYNTHETIC','local-only',$2,'{}',100000,$2,$3,$4)", [ledgerId, "SYNTHETIC-" + id, paymentId, at(4)]);
  await moneyPool.query("INSERT INTO payment_allocations(ledger_id,payment_id,amount) VALUES($1,$2,100000)", [ledgerId, paymentId]);
}
const settings = { goal: "DEMO-PYTHON", courseIds: [courseId], start: shift(today, -3), deadline: shift(today, 7), weekdays: [0, 1, 2, 3, 4, 5, 6], known: [], limit: 5, reminder: "20:00" };
for (let i = 0; i < 10; i++) {
  const grants = [{ courseId, enrollmentId: enrollmentIds[i], classId, branchId: branch }];
  await pool.query("INSERT INTO study_plans(account_id,version,settings,grants,targets,next_day,dataset) VALUES($1,1,$2,$3,'{}',$4,'synthetic')", [students[i], settings, JSON.stringify(grants), today]);
  const result = { day: yesterday, closed: true, paused: false, version: 1, extra: [], cumulative: {}, items: ["lists", "loops", "csv", lessons[0].id, lessons[1].id].map((lessonId, n) => ({ id: randomUUID(), courseId, lessonId, enrollmentId: enrollmentIds[i], classId, branchId: branch, curriculum: 1, kind: "new", done: n < (i < 6 ? 5 : i < 9 ? 4 : 0) })) };
  await pool.query("INSERT INTO study_days(account_id,day,result) VALUES($1,$2,$3)", [students[i], yesterday, result]);
  await pool.query("INSERT INTO study_account_links VALUES($1,$2,$3)", [students[i], learners[i], branch]);
}
const servers = [], auth = { secret: randomUUID(), issuer: "acceptance", audience: "acceptance", identityUrl: "" };
async function listen(app) { const server = app.listen(0, "127.0.0.1"); servers.push(server); await new Promise(r => server.once("listening", r)); return "http://127.0.0.1:" + server.address().port; }
const profile = claims => ({ id: claims.sub, name: claims.role === "student" ? identities.find(i => i.accountId === claims.sub)?.name : "Giám đốc · Mô phỏng", email: "synthetic@example.test", role: claims.role, branchIds: claims.branchIds, active: true });
auth.identityUrl = await listen(createApp("acceptance-identity", app => {
  app.post("/api/v1/auth/introspect", async (req, res) => res.json({ data: await verifyAccessToken(req.get("authorization").slice(7), auth) }));
  app.get("/api/v1/auth/me", async (req, res) => res.json({ data: profile(await verifyAccessToken(req.get("authorization").slice(7), auth)) }));
  app.get("/api/v1/auth/learner", async (req, res) => { const user = await verifyAccessToken(req.get("authorization").slice(7), auth); res.json({ data: { accountId: user.sub, memberships: identities.filter(i => i.accountId === user.sub).map(({ learnerId, branchId }) => ({ learnerId, branchId })) } }); });
  app.get("/api/v1/learner-identities", (_req, res) => res.json({ data: identities }));
  app.post("/internal/iam/machine/token", (_req, res) => res.json({ data: { accessToken: "synthetic-local-source" } }));
  app.post("/internal/iam/machine/introspect", (req, res) => res.json({ data: { sub: "synthetic-source", iat: 1, exp: 9999999999, aud: req.body.audience, kind: "machine", credentialVersion: 1, scope: req.body.scope, workflows: ["WF-11"] } }));
}));
process.env.CATALOG_LEARNING_SECRET = process.env.CATALOG_LEARNING_SECRET || randomUUID();
const catalog = await listen(createApp("acceptance-catalog", app => registerCatalogRoutes(app, auth)));
const enrollment = await listen(createApp("acceptance-enrollment", app => {
  registerEnrollmentInsights(app, ordersPool, auth);
  app.get("/api/v1/public-checkouts/classes/:id", (_req, res) => res.json({ data: [{ id: classId, name: "Python buổi tối", code: "PY-SYNTHETIC", branchId: branch, availableSeats: 10, version: 1, startsAt: at(31) }] }));
  app.get("/api/v1/student/enrollments", async (req, res) => { const user = await verifyAccessToken(req.get("authorization").slice(7), auth), i = students.indexOf(user.sub); res.json({ data: i >= 0 && i < 10 ? [{ id: enrollmentIds[i], status: "CONFIRMED", learnerId: learners[i], branchId: branch, snapshot: { packageId: packs[0], courseId, amountDue: 100000 }, currentEntitlement: { classId, packageId: packs[0], state: "ACTIVE", amount: 100000, remainingSessions: 12, expiresAt: null } }] : [] }); });
}));
const payment = await listen(createApp("acceptance-payment", app => registerPaymentInsights(app, moneyPool, auth)));
const organization = await listen(createApp("acceptance-organization", app => {
  app.get("/api/v1/branches", (_req, res) => res.json({ data: [{ id: branch, name: "Chi nhánh nghiệm thu", active: true }] }));
  app.get("/api/v1/classes", (_req, res) => res.json({ data: [{ id: classId, name: "Python buổi tối", courseId, branchId: branch }], pagination: { page: 1, pageSize: 100, total: 1 } }));
}));
const reporting = await listen(createReportingApp(pool, auth, { enrollment, payment, catalog, catalogSecret: process.env.CATALOG_LEARNING_SECRET, sourceClientId: "synthetic-source", sourceClientSecret: randomUUID() }));
const gateway = await listen(createGatewayApp(auth, { catalog, org: organization, classes: organization, enrollment, payment, reporting }));
const tokens = {};
for (const [name, role, id] of [["center", "center_director", randomUUID()], ["branch", "branch_director", randomUUID()], ["student", "student", students[0]]]) tokens[name] = await signAccessToken({ id, role, branchIds: [branch] }, randomUUID(), auth, 7200);
const query = new URLSearchParams({ start, end: today, dataset: "synthetic" });
async function report(path, name = "center") {
  const response = await fetch(gateway + path, { headers: { authorization: "Bearer " + tokens[name] } });
  const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body.data;
}
const business = await report("/api/v1/reports/courses?" + query), study = await report("/api/v1/reports/study?" + query);
assert.deepEqual([business.totals.views, business.totals.viewers, business.totals.favorites, business.funnel.rate], [1200, 800, 120, 0.09]);
assert.deepEqual([business.funnel.eligible, business.funnel.preview, business.funnel.ordered, business.funnel.confirmed], [500, 100, 60, 45]);
assert.equal(business.totals.net, "4500000");
assert.deepEqual([study.totals.fullRate, study.totals.completionRate], [0.6, 0.84]);
const restricted = await report("/api/v1/reports/courses?" + query, "branch"); assert.equal(restricted.totals.views, null);
const forbidden = await fetch(gateway + "/api/v1/reports/study?" + query + "&branchId=" + otherBranch, { headers: { authorization: "Bearer " + tokens.branch } }); assert.equal(forbidden.status, 403);
await writeFile(dir + "/measurements.json", JSON.stringify({ business, study }, null, 2), { flag: "wx" });
await writeFile(dir + "/runtime.json", JSON.stringify({ gateway, catalog, secret: process.env.CATALOG_LEARNING_SECRET, tokens, courseId, packageId: packs[0], secondPackage: packs[1], students: students.slice(0, 10), branch, classId, start, today }, null, 2), { flag: "wx" });
console.log(JSON.stringify({ result: "PASS", gateway, catalog, evidence: dir, checks: "1200/800/120/9%, 60%/84%, branch isolation" }));
if (process.argv.includes("--serve")) await new Promise(resolve => { process.once("SIGINT", resolve); process.once("SIGTERM", resolve); });
for (const server of servers) server.close();
await Promise.all([pool.end(), ordersPool.end(), moneyPool.end(), catalogPool.end()]);
