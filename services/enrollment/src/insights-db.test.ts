import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "@spacex/http";
import { messagingSchema } from "@spacex/messaging";
import { registerEnrollmentInsights } from "./insights.js";

const database = process.env.CATALOG_TEST_DATABASE_URL;
describe.skipIf(!database)("durable enrollment facts for course analytics", () => {
  const schema = "ei_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Pool({ connectionString: database });
  const pool = new pg.Pool({ connectionString: database, options: "-c search_path=" + schema + ",public" });
  const oldDraft = randomUUID(), newDraft = randomUUID(), enrollment = randomUUID(), branch = randomUUID(), packageId = randomUUID(), courseId = randomUUID();
  const classId = randomUUID(), learner = randomUUID(), confirmedAt = "2026-11-15T12:30:00.000Z";
  let server: Server, identity: Server, base: string;
  const offer = { packageId, termsVersion: "DEMO-N8N05-2026-11-14-v1", quote: { courseId }, cls: { id: classId, branchId: branch }, journeyId: randomUUID() };
  const insertDraft = (id: string) => pool.query("INSERT INTO self_registrations(id,enrollment_id,browser_key_hash,event_id,offer) VALUES($1,$2,$3,$4,$5)", [id, randomUUID(), "synthetic-" + id, randomUUID(), offer]);
  beforeAll(async () => {
    await admin.query("CREATE SCHEMA " + schema);
    for (const file of ["0001.sql", "0002_adjustments.sql", "0004_self_registration.sql"])
      await pool.query(await readFile(new URL("../migrations/" + file, import.meta.url), "utf8"));
    await pool.query(messagingSchema);
    await insertDraft(oldDraft);
    const confirmation = randomUUID(), actor = randomUUID();
    const snapshot = { classId, packageId, learnerId: learner, quote: { courseId }, termsVersion: offer.termsVersion };
    await pool.query("INSERT INTO confirmations(id,enrollment_id,actor_id,session_id,branch_id,snapshot,payload,operation_key,event_id) VALUES($1,$2,$3,$4,$5,$6,'{}',$7,$8)", [confirmation, enrollment, actor, randomUUID(), branch, snapshot, randomUUID(), randomUUID()]);
    await pool.query("INSERT INTO enrollments(id,confirmation_id,actor_id,branch_id,learner_id,class_id,snapshot,status,correlation_id) VALUES($1,$2,$3,$4,$5,$6,$7,'CONFIRMED','synthetic')", [enrollment, confirmation, actor, branch, learner, classId, snapshot]);
    await pool.query("INSERT INTO event_outbox(id,event) VALUES($1,$2)", [randomUUID(), { type: "enrollment.confirmed", entityId: enrollment, occurredAt: confirmedAt }]);
    await pool.query(await readFile(new URL("../migrations/0005_interest.sql", import.meta.url), "utf8"));
    await pool.query(await readFile(new URL("../migrations/0005_online_checkout.sql", import.meta.url), "utf8"));
    await pool.query("DELETE FROM event_outbox");
    await insertDraft(newDraft);
    identity = createApp("source-identity", app => app.post("/internal/iam/machine/introspect", (req, res) => res.json({ data: {
      sub: "test", iat: 1, exp: 9999999999, aud: req.body.audience, kind: "machine", credentialVersion: 1, scope: req.body.scope, workflows: ["WF-11"],
    } }))).listen(0, "127.0.0.1");
    await new Promise<void>(resolve => identity.once("listening", resolve));
    server = createApp("enrollment-source-test", app => registerEnrollmentInsights(app, pool, {
      secret: randomUUID(), issuer: "test", audience: "test", identityUrl: "http://127.0.0.1:" + (identity.address() as AddressInfo).port,
    })).listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve)); base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    server?.close(); identity?.close(); await pool.end(); await admin.query("DROP SCHEMA " + schema + " CASCADE"); await admin.end();
  });
  it("keeps unknown legacy preview times null and starts measuring only new previews", async () => {
    expect((await pool.query("SELECT created_at FROM self_registrations WHERE id=$1", [oldDraft])).rows[0].created_at).toBeNull();
    expect((await pool.query("SELECT created_at FROM self_registrations WHERE id=$1", [newDraft])).rows[0].created_at).toBeInstanceOf(Date);
  });
  it("preserves the actual confirmation time after outbox history is purged", async () => {
    const response = await fetch(base + "/internal/reporting/course-source?start=2026-11-01&end=2026-11-30", { headers: { authorization: "Bearer synthetic-source" } });
    expect(response.status).toBe(200);
    const rows = (await response.json()).data;
    expect(rows.find((r: { id: string }) => r.id === enrollment)).toMatchObject({ confirmedAt, effectiveAt: confirmedAt, packageId, courseId });
    expect(rows).toHaveLength(3);
  });
  it("expands every cart item with its own journey and confirmation without changing legacy single previews", async () => {
    const rows = await pool.query<{ enrollment_id: string }>("SELECT enrollment_id FROM self_registrations WHERE id IN ($1,$2)", [oldDraft, newDraft]);
    const legacyIds = rows.rows.map(row => row.enrollment_id);
    const lines = [0, 1].map(() => ({
      id: randomUUID(), enrollment_id: randomUUID(), event_id: randomUUID(), learnerId: randomUUID(),
      offer: { packageId: randomUUID(), termsVersion: offer.termsVersion, quote: { courseId: randomUUID() },
        cls: { id: randomUUID(), branchId: randomUUID() }, journeyId: randomUUID() },
    }));
    const first = lines[0];
    await pool.query("INSERT INTO self_registrations(id,enrollment_id,browser_key_hash,event_id,offer,cart_items) VALUES($1,$2,$3,$4,$5,$6)",
      [first.id, first.enrollment_id, "synthetic-" + first.id, first.event_id, first.offer,
        JSON.stringify(lines.map(({ id, enrollment_id, event_id, offer }) => ({ id, enrollment_id, event_id, offer })))]);
    for (const line of lines) {
      const { offer: selected } = line;
      const snapshot = { selfRegistration: true, classId: selected.cls.id, packageId: selected.packageId,
        learnerId: line.learnerId, quote: selected.quote, termsVersion: selected.termsVersion };
      await pool.query("INSERT INTO confirmations(id,enrollment_id,actor_id,session_id,branch_id,snapshot,payload,operation_key,event_id) VALUES($1,$2,$3,$4,$5,$6,'{}',$7,$8)",
        [line.id, line.enrollment_id, randomUUID(), randomUUID(), selected.cls.branchId, snapshot, randomUUID(), line.event_id]);
    }
    const response = await fetch(base + "/internal/reporting/course-source?start=2026-11-01&end=2026-11-30", { headers: { authorization: "Bearer synthetic-source" } });
    expect(response.status).toBe(200);
    const result = (await response.json()).data;
    expect(result).toHaveLength(5);
    expect(new Set(result.map((row: { id: string }) => row.id)).size).toBe(5);
    for (const line of lines) {
      expect(result.find((row: { id: string }) => row.id === line.enrollment_id)).toMatchObject({
        learnerId: line.learnerId, branchId: line.offer.cls.branchId, classId: line.offer.cls.id,
        packageId: line.offer.packageId, courseId: line.offer.quote.courseId, journeyId: line.offer.journeyId, dataset: "synthetic",
      });
    }
    for (const id of legacyIds) expect(result.find((row: { id: string }) => row.id === id)).toMatchObject({ packageId, courseId, journeyId: offer.journeyId });
  });
});
