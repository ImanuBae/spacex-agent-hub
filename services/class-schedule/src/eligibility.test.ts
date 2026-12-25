import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { createClassApp } from "./app.js";

type MockClassRow = {
  id: string;
  code: string;
  name: string;
  course_id: string;
  package_id: string;
  branch_id: string;
  teacher_id: string | null;
  teacher_account_id: string | null;
  mode: "online" | "onsite";
  self_paced: boolean;
  session_count: number;
  room_id: string | null;
  online_url: string | null;
  capacity: number;
  minimum_size: number;
  minimum_policy_version: string | null;
  registration_closes_at: Date;
  decision_at: Date;
  status: "DRAFT" | "PLANNED" | "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  version: number;
};
type MockSessionRow = {
  class_id: string;
  starts_at: Date;
  ends_at: Date;
  active: boolean;
  retired_revision: number | null;
};
type MockHoldRow = {
  class_id: string;
  status: "HELD" | "COMMITTED" | "CANCELLED" | "EXPIRED";
  expires_at: Date;
  learner_id: string;
  actor_id: string;
  enrollment_id: string;
};

const uuid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const branchA = uuid(1);
const branchB = uuid(2);
const courseA = uuid(10);
const courseB = uuid(11);
const pkgOpen = uuid(20);
const pkgSoldOut = uuid(21);
const pkgClosed = uuid(22);
const pkgSelfPaced = uuid(23);
const pkgBadSchedule = uuid(24);
const pkgMissingCond = uuid(25);
const pkgWrongCourse = uuid(26);
const pkgWrongBranch = uuid(27);
const pkgWrongMode = uuid(28);
const pkgExpiredCutoff = uuid(29);
const pkgMinSize = uuid(30);

const auth = {
  secret: "class-eligibility-test-secret-at-least-32-bytes",
  issuer: "class-test",
  audience: "class-test",
  identityUrl: "http://127.0.0.1:1",
};
const classEligibilitySecret = "fixture-only-class-catalog-shared-secret-32";
const classConfig = { classEligibilitySecret, orgUrl:"http://127.0.0.1:1", catalogUrl:"http://127.0.0.1:1", demo:false,ttlSeconds:1200 };

function createMockPool(
  now: Date,
  classes: MockClassRow[],
  sessions: MockSessionRow[],
  holds: MockHoldRow[],
) {
  const executed: string[] = [];
  const client = {
    async query(sql: string, params: unknown[] = []) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      executed.push(normalized);
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SET TRANSACTION)/i.test(normalized)) return { rows: [], rowCount: 0 };
      if (normalized.includes("FROM holds WHERE class_id=$1")) {
        const classId = params[0] as string;
        const scoped = holds.filter(h => h.class_id === classId);
        const committed = scoped.filter(h => h.status === "COMMITTED").length;
        const held = scoped.filter(h => h.status === "HELD" && h.expires_at > now).length;
        return { rows: [{ now, committed, held }], rowCount: 1 };
      }
      if (normalized.includes("SELECT transaction_timestamp() AS now")) return { rows: [{ now }], rowCount: 1 };
      if (normalized.includes("FROM classes c JOIN jsonb_to_recordset")) {
        const offers = JSON.parse(String(params[0])) as { courseId: string; packageId: string }[];
        const branchId = params[1] as string;
        const mode = params[2] as string | null;
        const matched = classes
          .filter(r =>
            r.branch_id === branchId &&
            (!mode || r.mode === mode) &&
            offers.some(o => o.courseId === r.course_id && o.packageId === r.package_id))
          .sort((a, b) => {
            const openDiff = Number(b.status === "OPEN") - Number(a.status === "OPEN");
            if (openDiff) return openDiff;
            const futureDiff = Number(b.registration_closes_at > now) - Number(a.registration_closes_at > now);
            if (futureDiff) return futureDiff;
            return b.registration_closes_at.getTime() - a.registration_closes_at.getTime() || a.code.localeCompare(b.code);
          });
        const counts = new Map<string, number>();
        const rows = matched.filter(r => {
          const n = (counts.get(r.package_id) ?? 0) + 1;
          counts.set(r.package_id, n);
          return n <= 20;
        });
        return { rows, rowCount: rows.length };
      }
      if (normalized.includes("FROM sessions WHERE class_id=$1")) {
        const classId = params[0] as string;
        const rows = sessions
          .filter(s => s.class_id === classId && s.active)
          .sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime())
          .map(s => ({ starts_at: s.starts_at, ends_at: s.ends_at }));
        return { rows, rowCount: rows.length };
      }
      throw new Error(`Unexpected SQL in eligibility test: ${normalized}`);
    },
    release() {},
  };
  return {
    executed,
    pool: { async connect() { return client; } } as unknown as Pool,
  };
}

const servers: Server[] = [];
afterEach(async () => {
  while (servers.length) {
    const server = servers.pop()!;
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

async function start(pool: Pool) {
  const app = createClassApp(pool, auth, classConfig);
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("POST /internal/classes/registration-eligibility", () => {
  const now = new Date("2026-12-25T10:00:00.000Z");
  const cutoff = new Date("2026-12-26T10:00:00.000Z");
  const decision = new Date("2026-12-27T09:00:00.000Z");
  const s1Start = new Date("2026-12-27T10:00:00.000Z");
  const s1End = new Date("2026-12-27T12:00:00.000Z");

  const baseClass = (overrides: Partial<MockClassRow>): MockClassRow => ({
    id: uuid(100), code: "CLS-1", name: "Secret Class Name",
    course_id: courseA, package_id: pkgOpen, branch_id: branchA,
    teacher_id: uuid(901), teacher_account_id: uuid(902),
    mode: "online", self_paced: false, session_count: 1,
    room_id: null, online_url: "https://private.example.test/room",
    capacity: 2, minimum_size: 0, minimum_policy_version: null,
    registration_closes_at: cutoff, decision_at: decision,
    status: "OPEN", version: 3,
    ...overrides,
  });

  it("uses REPEATABLE READ READ ONLY, derives live seats/conditions, and leaks zero PII", async () => {
    const classes: MockClassRow[] = [
      baseClass({ id: uuid(101), code: "OPEN-1", package_id: pkgOpen, capacity: 2 }),
      baseClass({ id: uuid(102), code: "FULL-1", package_id: pkgSoldOut, capacity: 2 }),
      baseClass({ id: uuid(103), code: "CLOSED-1", package_id: pkgClosed, status: "PLANNED" }),
      baseClass({ id: uuid(104), code: "SELF-1", package_id: pkgSelfPaced, self_paced: true, teacher_id: null, teacher_account_id: null, session_count: 5 }),
      baseClass({ id: uuid(105), code: "BADSCHED-1", package_id: pkgBadSchedule, session_count: 2 }),
      baseClass({ id: uuid(106), code: "MISSING-1", package_id: pkgMissingCond, teacher_id: null }),
      baseClass({ id: uuid(107), code: "WRONGCOURSE-1", course_id: courseB, package_id: pkgWrongCourse }),
      baseClass({ id: uuid(108), code: "WRONGBRANCH-1", branch_id: branchB, package_id: pkgWrongBranch }),
      baseClass({ id: uuid(109), code: "WRONGMODE-1", mode: "onsite", room_id: uuid(903), online_url: null, package_id: pkgWrongMode }),
      baseClass({ id: uuid(110), code: "EXPIRED-1", package_id: pkgExpiredCutoff, registration_closes_at: new Date("2026-12-25T10:00:00.000Z") }),
      baseClass({ id: uuid(111), code: "MINSIZE-1", package_id: pkgMinSize, minimum_size: 2, minimum_policy_version: "v1", decision_at: new Date("2026-12-25T09:59:00.000Z"), registration_closes_at: new Date("2026-12-25T10:30:00.000Z") }),
    ];
    const sessions: MockSessionRow[] = [
      { class_id: uuid(101), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(102), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(103), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(105), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(106), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(107), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(108), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(109), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(110), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
      { class_id: uuid(111), starts_at: s1Start, ends_at: s1End, active: true, retired_revision: null },
    ];
    const holds: MockHoldRow[] = [
      // Open class: 1 active committed + 1 expired hold => 1 seat left
      { class_id: uuid(101), status: "COMMITTED", expires_at: new Date("2026-12-26T00:00:00.000Z"), learner_id: uuid(801), actor_id: uuid(802), enrollment_id: uuid(803) },
      { class_id: uuid(101), status: "HELD", expires_at: new Date("2026-12-25T09:59:59.000Z"), learner_id: uuid(804), actor_id: uuid(805), enrollment_id: uuid(806) },
      // Sold-out class: 1 committed + 1 active held => 0 seats left
      { class_id: uuid(102), status: "COMMITTED", expires_at: new Date("2026-12-26T00:00:00.000Z"), learner_id: uuid(811), actor_id: uuid(812), enrollment_id: uuid(813) },
      { class_id: uuid(102), status: "HELD", expires_at: new Date("2026-12-25T10:15:00.000Z"), learner_id: uuid(814), actor_id: uuid(815), enrollment_id: uuid(816) },
    ];
    const { pool, executed } = createMockPool(now, classes, sessions, holds);
    const base = await start(pool);
    const offers = [
      { courseId: courseA, packageId: pkgOpen },
      { courseId: courseA, packageId: pkgSoldOut },
      { courseId: courseA, packageId: pkgClosed },
      { courseId: courseA, packageId: pkgSelfPaced },
      { courseId: courseA, packageId: pkgBadSchedule },
      { courseId: courseA, packageId: pkgMissingCond },
      { courseId: courseA, packageId: pkgWrongCourse },
      { courseId: courseA, packageId: pkgWrongBranch },
      { courseId: courseA, packageId: pkgWrongMode },
      { courseId: courseA, packageId: pkgExpiredCutoff },
      { courseId: courseA, packageId: pkgMinSize },
    ];

    const response = await fetch(`${base}/internal/classes/registration-eligibility`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-class-eligibility-secret":classEligibilitySecret },
      body: JSON.stringify({ requestId:uuid(777), branchId: branchA, mode: "online", offers }),
    });
    const raw = await response.text();
    expect(response.status, raw).toBe(200);
    const { data } = JSON.parse(raw);

    expect(executed).toContain("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(executed.some(sql => /^(INSERT|UPDATE|DELETE)\b/i.test(sql))).toBe(false);

    for (const forbidden of [
      "learnerId", "actorId", "enrollmentId", "teacherId", "teacherAccountId",
      "roomId", "onlineUrl", "holds", "missingConditions", "Secret Class Name",
      "OPEN-1", "private.example.test", uuid(801), uuid(901), uuid(902), uuid(903),
    ]) {
      expect(raw).not.toContain(forbidden);
    }

    const byPkg = new Map<string, { registerable: boolean; classes: Array<Record<string, unknown>> }>(
      data.offers.map((o: { packageId: string; registerable: boolean; classes: Array<Record<string, unknown>> }) => [o.packageId, o]),
    );
    expect(data.serverTime).toBe(now.toISOString()); expect(data.requestId).toBe(uuid(777)); expect(response.headers.get("cache-control")).toBe("no-store");
    expect(byPkg.get(pkgOpen)).toMatchObject({ registerable: true, classes: [{ classId: uuid(101), availableSeats: 1, ready: true, registerable: true }] });
    expect(byPkg.get(pkgSoldOut)).toMatchObject({ registerable: false, classes: [{ classId: uuid(102), availableSeats: 0, ready: true, registerable: false }] });
    expect(byPkg.get(pkgClosed)).toMatchObject({ registerable: false, classes: [{ classId: uuid(103), status: "PLANNED", registerable: false }] });
    expect(byPkg.get(pkgSelfPaced)).toMatchObject({ registerable: true, classes: [{ classId: uuid(104), selfPaced: true, sessions: [], registerable: true }] });
    expect(byPkg.get(pkgBadSchedule)).toMatchObject({ registerable: false, classes: [{ classId: uuid(105), ready: false, registerable: false }] });
    expect(byPkg.get(pkgMissingCond)).toMatchObject({ registerable: false, classes: [{ classId: uuid(106), ready: false, registerable: false }] });
    expect(byPkg.get(pkgWrongCourse)).toMatchObject({ registerable: false, classes: [] });
    expect(byPkg.get(pkgWrongBranch)).toMatchObject({ registerable: false, classes: [] });
    expect(byPkg.get(pkgWrongMode)).toMatchObject({ registerable: false, classes: [] });
    expect(byPkg.get(pkgExpiredCutoff)).toMatchObject({ registerable: false, classes: [{ classId: uuid(110), registerable: false }] });
    expect(byPkg.get(pkgMinSize)).toMatchObject({ registerable: false, classes: [{ classId: uuid(111), ready: false, registerable: false }] });
  });

  it("rejects invalid payloads strictly without touching the database", async () => {
    const { pool, executed } = createMockPool(now, [], [], []);
    const base = await start(pool);
    const proper={requestId:uuid(777),branchId:branchA,offers:[{courseId:courseA,packageId:pkgOpen}]};
    for(const headers of [{"content-type":"application/json"},{"content-type":"application/json","x-class-eligibility-secret":"wrong"}]) {
      const denied=await fetch(`${base}/internal/classes/registration-eligibility`,{method:"POST",headers,body:JSON.stringify(proper)});
      expect(denied.status).toBe(403);
    }
    for (const body of [
      { branchId: branchA, offers: [] },
      { branchId: branchA, offers: [{ courseId: courseA, packageId: pkgOpen }], extra: true },
      { branchId: branchA, offers: [{ courseId: courseA, packageId: pkgOpen }, { courseId: courseA, packageId: pkgOpen }] },
      { branchId: "not-a-uuid", offers: [{ courseId: courseA, packageId: pkgOpen }] },
      { branchId: branchA, offers: Array.from({ length: 61 }, (_, i) => ({ courseId: courseA, packageId: uuid(500 + i) })) },
    ]) {
      const response = await fetch(`${base}/internal/classes/registration-eligibility`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-class-eligibility-secret":classEligibilitySecret },
        body: JSON.stringify({requestId:uuid(777),...body}),
      });
      expect(response.status).toBe(400);
    }
    expect(executed).toEqual([]);
  });
});
