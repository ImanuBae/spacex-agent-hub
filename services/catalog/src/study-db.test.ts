import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { StudyView } from "@spacex/contracts";
import { createApp } from "./app.js";
import { registerLearningRoutes } from "./learning.js";
import { rollover } from "./study-days.js";
import { shift } from "./study-schedule.js";

const database = process.env.CATALOG_TEST_DATABASE_URL;
describe.skipIf(!database)("study on migrated PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: database });
  const courseId = randomUUID(), code = "OER-" + courseId;
  const lessons = Array.from({ length: 20 }, (_, i) => ({ id: randomUUID(), title: "Lesson " + i, materials: [] as object[] }));
  const mediaId = randomUUID();
  lessons[0].materials.push({ id: mediaId, kind: "video" });
  const secret = randomUUID(), grants = [{ courseId }];
  const accounts: string[] = [];
  let server: Server, base: string;
  const start = "2040-01-02";
  const settings = { start, deadline: shift(start, 3), limit: 5, weekdays: [1,2,3,4,5,6,0],
    reminder: "20:00", goal: code, courseIds: [courseId], known: [] };
  function clock(day: number, time = "20:10") {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse(shift(start, day) + "T" + time + ":00+07:00"));
  }
  const request = (path: string, body: object, method = "POST") => fetch(base + "/internal/" + path, {
    method, headers: { "x-catalog-learning-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  async function read(response: Promise<Response>) {
    const res = await response;
    const body = await res.json();
    expect(res.status, JSON.stringify(body.error)).toBe(200);
    return body.data;
  }
  const view = (account: string, command: object = { kind: "view" }, permissions: object[] = grants): Promise<StudyView> =>
    read(request("study/" + account, { command, grants: permissions }));
  const mark = (account: string, index: number, version: number, completed = true, operationId = randomUUID()) =>
    request("learning/" + courseId + "/" + account, { version, operationId,
      change: { kind: "complete", lessonId: lessons[index].id, completed } }, "PUT");
  async function setup(options = {}) {
    clock(0);
    const account = randomUUID();
    accounts.push(account);
    const input = { settings: { ...settings, ...options }, version: 0 };
    const p = await view(account, { ...input, kind: "preview" });
    const initial = await view(account, { ...input, kind: "save", preview: p.draft!.preview });
    expect(initial.days[0].items).toHaveLength(5);
    return account;
  }
  beforeAll(async () => {
    await pool.query(`INSERT INTO courses(id,code,name,goal,level,delivery_modes,price_vnd,status)
      VALUES($1,$2,'Synthetic','Test','beginner','{online}',0,'active')`, [courseId,code]);
    await pool.query("INSERT INTO course_curricula(course_id,published_version,published_modules) VALUES($1,1,$2)",
      [courseId, JSON.stringify([{ id: randomUUID(), lessons }])]);
    server = createApp("study-test", app => registerLearningRoutes(app, pool, secret)).listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    server?.close();
    for (const table of ["study_plans","study_events","course_learning_progress"])
      await pool.query("DELETE FROM " + table + " WHERE account_id=ANY($1)", [accounts]);
    await pool.query("DELETE FROM course_curricula WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM study_curricula WHERE course_id=$1", [courseId]);
    await pool.query("DELETE FROM courses WHERE id=$1", [courseId]);
    await pool.end();
  });
  it("records once, reconciles 4/5 across devices and preserves a closed day", async () => {
    const account = await setup();
    const op = randomUUID();
    const first = await read(mark(account, 0, 0, true, op));
    for (let i=1;i<4;i++) await read(mark(account, i, i));
    expect(await read(mark(account, 0, 0, true, op))).toEqual(first);
    expect((await mark(account, 5, 3)).status).toBe(409);
    expect((await view(account, { kind: "view", active: code + "/" + lessons[4].id })).reminder).toBeUndefined();
    expect((await view(account)).reminder).toBe("due");
    const remind = { kind: "remind", day: start, version: 1, choice: "shown" };
    await Promise.all([view(account, remind), view(account, remind)]);
    const later = await view(account, { ...remind, choice: "later" });
    expect(later.forecast?.days[0].items.filter(i => i.kind === "makeup")).toHaveLength(1);
    expect(later.forecast?.finish).toBe(shift(start, 4));
    expect((await view(account)).reminder).toBe("later");
    await read(mark(account, 4, 4));
    const complete = await view(account);
    expect(complete.reminder).toBeUndefined();
    expect(complete.days[0].items.filter(i => i.done)).toHaveLength(5);
    expect(complete.forecast?.finish).toBe(shift(start, 3));
    await read(mark(account, 4, 5, false));
    clock(1,"00:01");
    await rollover(pool, account);
    await rollover(pool, account);
    const next = await view(account);
    expect(next.days).toHaveLength(2);
    expect(next.days[0].closed).toBe(true);
    expect(next.days[1].items.map(i => i.kind)).toEqual(["makeup","new","new","new","new"]);
    expect(next.days[1].items[0].original).toBe(next.days[0].items[4].id);
    await read(mark(account, 4, 6));
    await read(mark(account, 3, 7, false));
    const final = await view(account);
    expect(final.days.map(d => d.items.filter(i => i.done).length)).toEqual([4,1]);
    expect(final.days[1].cumulative[courseId].actual).toBe(4);
    expect((await pool.query("SELECT id FROM study_events WHERE kind='reminder' AND account_id=$1", [account])).rowCount).toBe(1);
  });
  it("handles early work, no login, pause, expiry, loss of access and stale settings", async () => {
    const account = await setup({ weekdays: [1,3,4], deadline: shift(start, 7) });
    await read(mark(account, 9, 0));
    const early = await view(account);
    expect(early.days[0].extra).toHaveLength(1);
    expect(early.days[0].items.filter(i => i.done)).toHaveLength(0);
    expect(early.forecast?.days.flatMap(d => d.items).some(i => i.lessonId === lessons[9].id)).toBe(false);
    clock(3);
    const result = await view(account);
    expect(result.days.map(d => d.items.length)).toEqual([5,0,5,5]);
    expect(result.support).toBe(true);
    expect((await view(account, { kind: "pause", version: 1, paused: true })).reminder).toBeUndefined();
    expect((await request("study/" + account, { grants, command: {kind:"pause", version:1, paused:false} })).status).toBe(409);
    clock(4);
    expect((await view(account)).days.at(-1)?.items).toHaveLength(0);
    for (const permissions of [[], [{ courseId, expiresAt: "2039-01-01T00:00:00Z" }]]) {
      const other = await setup();
      const revoked = await view(other, { kind: "view" }, permissions);
      expect(revoked.courses).toEqual([]);
      expect(revoked.reminder).toBeUndefined();
      expect(revoked.days[0].items.every(i => i.exempt === "access")).toBe(true);
    }
  });
  it("rejects stale previews, preserves today's list on edits and silences hidden reminders on both devices", async () => {
    const account = await setup();
    const changed = { ...settings, limit: 3 };
    const preview = await view(account, { kind: "preview", settings: changed, version: 1 });
    await read(mark(account, 0, 0));
    const save = { kind: "save", settings: changed, version: 1, preview: preview.draft?.preview };
    expect((await request("study/" + account, { grants, command: save })).status).toBe(409);
    save.preview = (await view(account, { kind: "preview", settings: changed, version: 1 })).draft?.preview;
    const updated = await view(account, save);
    expect((await view(account, save)).version).toBe(updated.version);
    expect(updated.days[0].items).toHaveLength(5);
    expect(updated.forecast?.days[0].items).toHaveLength(3);
    await view(account, { kind: "remind", day: start, choice: "hide", version: 2 });
    expect((await view(account)).reminder).toBeUndefined();
    clock(1, "19:59");
    expect((await view(account)).reminder).toBeUndefined();
    clock(1, "20:00");
    expect((await view(account)).reminder).toBe("due");
    expect((await view(account, { kind: "notification", reminder: null, version: 2 })).reminder).toBeUndefined();
  });
  it("counts overlapping tabs once and keeps playback position separate", async () => {
    const account = await setup(), path = "learning/" + courseId + "/" + account;
    const sessionId = randomUUID(), second = randomUUID(), lessonId = lessons[0].id;
    for (const [version, session] of [sessionId, second].entries()) {
      await read(request(path, { version, sessionId: session, change: { kind: "open", lessonId } }, "PUT"));
    }
    const video = await read(request(path, { version: 2, change: { kind: "video", lessonId, mediaId, seconds: 8000 } }, "PUT"));
    expect(video.lessons[lessonId]).toEqual({ mediaId, seconds: 8000 });
    const beat = { sessionId, lessonId, operationId: randomUUID(), seconds: 20 };
    for (const payload of [beat, beat, { ...beat, sessionId: second, operationId: randomUUID() }])
      expect((await request(path + "/activity", payload)).status).toBe(204);
    expect((await request(path + "/activity", { ...beat, seconds: 300 })).status).toBe(400);
    const { rows } = await pool.query("SELECT payload FROM study_events WHERE account_id=$1 AND kind='activity'", [account]);
    expect(rows).toHaveLength(2);
    expect(rows.reduce((n,r) => n + r.payload.seconds, 0)).toBe(20);
    expect((await view(account)).days[0].items.every(i => !i.done)).toBe(true);
  });
  it("keeps one result per quiz attempt and imports old milestones without counting a new completion", async () => {
    const account = randomUUID();
    accounts.push(account);
    const inserted = (await pool.query(`INSERT INTO courses(code,name,goal,level,delivery_modes,price_vnd)
      VALUES('DEMO-PYTHON','Synthetic','Test','beginner','{online}',0) ON CONFLICT DO NOTHING RETURNING id`)).rows[0];
    const python = inserted?.id ?? (await pool.query("SELECT id FROM courses WHERE code='DEMO-PYTHON'")).rows[0].id;
    try {
      const path = "learning/" + python + "/" + account;
      const input = { attempt: randomUUID(), quizId: "python-practice", version: 1, questions: [{ id: "first-index", skill: "python.list.index", correct: true }] };
      const send = () => read(request(path + "/quiz", input));
      expect((await send()).score).toBe(1);
      expect((await send()).score).toBe(1);
      input.questions[0].correct = false;
      expect((await request(path + "/quiz", input)).status).toBe(409);
      expect((await request(path + "/quiz", { ...input, questions: [{ ...input.questions[0], correct: true }],
        renderRevision: "a".repeat(64) })).status).toBe(409);
      expect((await pool.query("SELECT payload FROM study_events WHERE account_id=$1 AND id=$2", [account, input.attempt])).rows[0].payload.score).toBe(1);
      input.attempt = randomUUID();
      expect((await send()).score).toBe(0);
      const versioned = { ...input, attempt: randomUUID(), renderRevision: "a".repeat(64) };
      const sendVersioned = () => request(path + "/quiz", versioned);
      const first = await read(sendVersioned());
      expect(first.renderRevision).toBe(versioned.renderRevision);
      expect(await read(sendVersioned())).toEqual(first);
      expect((await request(path + "/quiz", { ...versioned, renderRevision:"b".repeat(64) })).status).toBe(409);
      expect((await pool.query("SELECT count(*)::int AS n FROM study_events WHERE account_id=$1 AND kind='quiz'", [account])).rows[0].n).toBe(3);
      await read(request(path, { version: 0, change: { kind: "import", last: "loops", completed: [{id:"lists",at:10}] } }, "PUT"));
      const v = await view(account, {kind:"view"}, [{courseId:python}]);
      expect(v.courses[0].lessons[0].done).toBe(true);
      expect(v.days).toEqual([]);
    } finally {
      await pool.query("DELETE FROM course_learning_progress WHERE account_id=$1", [account]);
      if (inserted) await pool.query("DELETE FROM courses WHERE id=$1", [python]);
    }
  });
  it("exempts a withdrawn lesson without leaking the lesson body into history", async () => {
    const account = await setup();
    await pool.query("UPDATE course_curricula SET published_version=2,published_modules=$2 WHERE course_id=$1",
      [courseId, JSON.stringify([{ id: randomUUID(), lessons: lessons.slice(1) }])]);
    expect((await view(account)).days[0].items[0].exempt).toBe("removed");
    expect(JSON.stringify((await pool.query("SELECT outline FROM study_curricula WHERE course_id=$1", [courseId])).rows)).not.toContain("Lesson");
  });
});
