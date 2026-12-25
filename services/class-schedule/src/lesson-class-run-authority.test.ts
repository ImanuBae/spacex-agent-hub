import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { createClassApp } from "./app.js";

const SECRET = "run-authority-dedicated-test-secret-01";
const LEGACY_ELIGIBILITY_SECRET = "legacy-eligibility-secret-for-tests-01";

const VALID_IDS = {
  classId: "a1111111-1111-4111-8111-111111111111",
  classRunId: "22222222-2222-4222-8222-222222222222",
  branchId: "33333333-3333-4333-8333-333333333333",
  courseId: "44444444-4444-4444-8444-444444444444",
  packageId: "55555555-5555-4555-8555-555555555555",
  otherUuid: "66666666-6666-4666-8666-666666666666",
} as const;

const VALID_DB_ROW = {
  class_id: VALID_IDS.classId,
  class_run_id: VALID_IDS.classRunId,
  course_id: VALID_IDS.courseId,
  package_id: VALID_IDS.packageId,
  branch_id: VALID_IDS.branchId,
  class_run_scope_valid: true,
  self_paced: false,
  status: "OPEN",
  version: 3,
  read_at: "2026-12-26T05:57:49.123Z",
};


const auth = {
  secret: "synthetic-class-run-auth-signing-key",
  issuer: "class-test",
  audience: "class-test",
  identityUrl: "http://127.0.0.1:1",
};
const enrollmentSecret = "synthetic-class-enrollment-test-secret";
const header = "x-class-run-authority-secret";
const { classId, courseId, packageId, branchId, classRunId, otherUuid } = VALID_IDS;
const scope = { classId, courseId, packageId, branchId };

type Fixture = {
  configured?: string | null;
  headers?: Record<string, string>;
  body?: unknown;
  raw?: string;
  queryString?: string;
  rows?: unknown[];
  fail?: string[];
  commitTag?: string;
};

// Exercise the real Express stack, shared error mapping and requireServiceSecret.
async function postAuthority(opts: Fixture = {}) {
  const query = vi.fn(async (sql: string, values?: string[]) => {
    const command = sql.trim().split(/\s/)[0];
    if (opts.fail?.includes(command)) throw new Error("synthetic-db-detail");
    if (command === "SELECT") {
      expect(values).toEqual([classId, branchId, courseId, packageId]);
      return { command, rows: opts.rows ?? [VALID_DB_ROW] };
    }
    return { command: command === "COMMIT" ? opts.commitTag ?? command : command, rows: [] };
  });
  const release = vi.fn();
  const connect = vi.fn(async () => {
    if (opts.fail?.includes("connect")) throw new Error("synthetic-db-detail");
    return { query, release };
  });
  const app = createClassApp({ connect } as unknown as Pool, auth, {
    demo: false, ttlSeconds: 1200, orgUrl: auth.identityUrl, catalogUrl: auth.identityUrl,
    classEligibilitySecret: LEGACY_ELIGIBILITY_SECRET, enrollmentSecret,
    classRunAuthoritySecret: opts.configured === null ? undefined : opts.configured ?? SECRET,
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    const url = "http://127.0.0.1:" + port + "/internal/classes/lesson-run-authority";
    const response = await fetch(url + (opts.queryString ?? ""), {
      method: "POST",
      headers: { "content-type": "application/json", ...(opts.headers ?? { [header]: SECRET }) },
      body: opts.raw ?? JSON.stringify(opts.body ?? scope),
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    const raw = await response.text();
    if (!response.ok) {
      for (const value of [SECRET, "synthetic-db-detail", ...Object.values(VALID_IDS)]) {
        expect(raw).not.toContain(value);
      }
    }
    const commands = query.mock.calls.map(([sql]) => sql.trim().split(/\s/)[0]);
    return { status: response.status, json: JSON.parse(raw), connect, query, commands, release };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

describe("internal lesson class run authority", () => {
  it.each([null, "", "  ", "short", " " + SECRET, LEGACY_ELIGIBILITY_SECRET, enrollmentSecret, auth.secret])(
    "fails closed without a dedicated credential (case %#)", async (configured) => {
      const result = await postAuthority({ configured, headers: { [header]: configured ?? LEGACY_ELIGIBILITY_SECRET } });
      expect(result.status).toBe(503);
      expect(result.connect).not.toHaveBeenCalled();
    },
  );

  const otherCredentials: Record<string, string>[] = [
    {}, { [header]: "incorrect" }, { [header]: LEGACY_ELIGIBILITY_SECRET },
    { "x-class-eligibility-secret": SECRET }, { authorization: "Bearer " + SECRET },
  ];
  it.each(otherCredentials)(
    "refuses other credentials before SQL (case %#)", async (headers) => {
      const result = await postAuthority({ headers });
      expect(result.status).toBe(403);
      expect(result.connect).not.toHaveBeenCalled();
    },
  );

  const invalid: Fixture[] = [
    { raw: "{" }, { body: [] }, { body: { classId } },
    { body: { ...scope, branchId: "invalid" } },
    { body: { ...scope, courseId: null } },
    { body: { ...scope, packageId: packageId + " " } },
    { queryString: "?classRunId=" + classRunId },
    { headers: { [header]: SECRET, "content-type": "text/plain" } },
    ...["runId", "classRunId", "runKey", "version", "status", "learnerId", "actor", "role"]
      .map((key) => ({ body: { ...scope, [key]: otherUuid } })),
  ];
  it.each(invalid)("rejects malformed or extended scope (case %#)", async (input) => {
    const result = await postAuthority(input);
    expect(result.status).toBe(400);
    expect(result.connect).not.toHaveBeenCalled();
  });

  it("reads only the exact four-way scope and projects no learner or grant fields", async () => {
    const result = await postAuthority({ body: { ...scope, classId: classId.toUpperCase() } });
    expect(result.status).toBe(200);
    expect(result.json).toEqual({ data: {
      ...scope, classRunId, selfPaced: false, status: "OPEN", version: 3, readAt: VALID_DB_ROW.read_at,
    } });
    expect(result.commands).toEqual(["BEGIN", "SELECT", "COMMIT"]);
    expect(result.query.mock.calls[0][0]).toMatch(/REPEATABLE READ READ ONLY/);
    const [sql, args] = result.query.mock.calls[1];
    expect(args).toEqual([classId, branchId, courseId, packageId]);
    expect(sql).toContain("WHERE id = $1::uuid");
    expect(sql).toContain("branch_id = $2::uuid");
    expect(sql).toContain("course_id = $3::uuid");
    expect(sql).toContain("package_id = $4::uuid");
    expect(sql).toContain("class_run_scope_valid IS TRUE");
    expect(sql).not.toMatch(/\*|holds|learner|enrollment|JOIN/i);
    expect(result.release).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each(["class_id", "branch_id", "course_id", "package_id", "absent"])(
    "returns the same not-found error for %s mismatch or no row", async (key) => {
      const rows = key === "absent" ? [] : [{ ...VALID_DB_ROW, [key]: otherUuid }];
      const result = await postAuthority({ rows });
      expect(result.status).toBe(404);
      expect(result.json.error).toEqual({ code: "NOT_FOUND", message: "Resource not found" });
    },
  );

  it.each([
    { class_run_id: null }, { class_run_id: "bad" }, { class_run_scope_valid: false },
    { status: "FUTURE" }, { self_paced: null }, { version: 0 }, { read_at: "yesterday" },
    { learner_id: otherUuid },
  ])("rejects invalid or overbroad snapshots (case %#)", async (overrides) => {
    expect((await postAuthority({ rows: [{ ...VALID_DB_ROW, ...overrides }] })).status).toBe(503);
  });

  it("rejects duplicate rows", async () => {
    expect((await postAuthority({ rows: [VALID_DB_ROW, VALID_DB_ROW] })).status).toBe(503);
  });

  it.each([
    { fail: ["connect"], commands: [], discard: null },
    { fail: ["BEGIN"], commands: ["BEGIN"], discard: true },
    { fail: ["SELECT"], commands: ["BEGIN", "SELECT", "ROLLBACK"], discard: false },
    { fail: ["SELECT", "ROLLBACK"], commands: ["BEGIN", "SELECT", "ROLLBACK"], discard: true },
    { fail: ["COMMIT"], commands: ["BEGIN", "SELECT", "COMMIT", "ROLLBACK"], discard: false },
    { commitTag: "ROLLBACK", commands: ["BEGIN", "SELECT", "COMMIT"], discard: true },
  ])("fails closed and releases safely on DB failure (case %#)", async (fixture) => {
    const result = await postAuthority(fixture);
    expect(result.status).toBe(503);
    expect(result.commands).toEqual(fixture.commands);
    if (fixture.discard === null) expect(result.release).not.toHaveBeenCalled();
    else expect(result.release).toHaveBeenCalledExactlyOnceWith(fixture.discard);
  });
});
