import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import { classReleaseConfig, classReleaseOwner } from "./lesson-class-release.js";

const courseId = randomUUID(),
  classId = randomUUID(),
  code = "DEMO-PYTHON",
  token = "synthetic-session";
const secret = randomUUID(),
  url = "https://classes.test";
const env = {
  LESSON_ADMIN_CLASS_RELEASE_ENABLED: "true",
  LESSON_ADMIN_CLASS_RELEASE_COURSES: JSON.stringify([code]),
  CLASS_RUN_AUTHORITY_SECRET: secret,
};
const config = classReleaseConfig(env, [code], url, [])!;
const cls = {
  id: classId,
  courseId,
  branchId: randomUUID(),
  packageId: randomUUID(),
  teacherId: randomUUID(),
  selfPaced: false,
  code: "CLS",
  name: "Synthetic",
  version: 7,
  status: "OPEN",
  onlineUrl: "https://private.test",
};
const target = { scope: "class" as const, classId, expectedClassVersion: 7 };
const run = {
  classId,
  courseId,
  branchId: cls.branchId,
  packageId: cls.packageId,
  selfPaced: false,
  status: cls.status,
  version: 7,
  classRunId: randomUUID(),
};
const actorId = randomUUID(),
  releaseId = randomUUID();
const slot = { package_id: cls.packageId, id: releaseId, revision: 4 };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setup(rows: unknown[] = [slot]) {
  const query = vi.fn(async (sql: string, args: string[]) => ({
    rows: sql.includes("FROM courses") ? [{ code }] : rows,
    args,
  }));
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const send = (data: unknown) => fetcher.mockResolvedValueOnce(Response.json({ data }));
  const proof = (change: object = {}, fields: object = {}) => {
    send({ ...cls, ...fields });
    send({ ...run, readAt: new Date().toISOString(), ...change });
  };
  const owner = () => classReleaseOwner({ query } as unknown as Pool, config, courseId, "lists", token);
  return { query, fetcher, send, proof, owner };
}
it("requires a separate secret and explicit subset regardless of the manual pilot", () => {
  expect(config.codes).toEqual([code]);
  for (const patch of [
    { LESSON_ADMIN_CLASS_RELEASE_ENABLED: undefined },
    { LESSON_ADMIN_CLASS_RELEASE_COURSES: "oops" },
    { LESSON_ADMIN_CLASS_RELEASE_COURSES: '["DEMO-SQL"]' },
    { LESSON_ADMIN_CLASS_RELEASE_COURSES: JSON.stringify([code, code]) },
    { CLASS_RUN_AUTHORITY_SECRET: undefined },
    { CLASS_RUN_AUTHORITY_SECRET: "x".repeat(31) },
    { CLASS_RUN_AUTHORITY_SECRET: " " + secret },
    { LESSON_SEAT_SECRET: secret },
    { LESSON_READ_SECRET: secret },
    { CATALOG_LEARNING_SECRET: secret },
  ]) {
    expect(classReleaseConfig({ ...env, ...patch }, [code], url, [])).toBeUndefined();
  }
  for (const host of [undefined, "file:///tmp", "https://user@classes.test", "https://classes.test/path"])
    expect(classReleaseConfig(env, [code], host, [])).toBeUndefined();
  expect(classReleaseConfig(env, [code], url, [secret])).toBeUndefined();
});
it("lists two bounded status pages without run lookup or private fields", async () => {
  const h = setup();
  for (const data of [
    [cls, { ...cls, id: randomUUID(), selfPaced: true }, { ...cls, id: randomUUID(), teacherId: null }],
    [],
  ])
    h.fetcher.mockResolvedValueOnce(
      Response.json({ data, pagination: { page: 1, pageSize: 25, total: data.length } }),
    );
  expect(await (await h.owner()).options(1)).toEqual({
    page: 1,
    hasMore: false,
    items: [{ id: classId, name: "Synthetic", code: "CLS", status: "OPEN", version: 7 }],
  });
  expect(h.fetcher).toHaveBeenCalledTimes(2);
  for (const [path, init] of h.fetcher.mock.calls) {
    expect(String(path)).toContain("/api/v1/classes?courseId=" + courseId);
    expect(init?.headers).toEqual({ authorization: "Bearer " + token });
  }
});
it("uses scoped owner credentials and exact slot even when an unrevoked release has elapsed", async () => {
  const h = setup();
  h.proof();
  expect(await (await h.owner()).selected(target)).toEqual({
    classId,
    code: cls.code,
    name: cls.name,
    status: "OPEN",
    version: 7,
    activeReleaseId: releaseId,
    activeRevision: 4,
  });
  const [path, init] = h.fetcher.mock.calls[1];
  expect(path).toBe(url + "/internal/classes/lesson-run-authority");
  expect(init?.headers).toEqual({ "content-type": "application/json", "x-class-run-authority-secret": secret });
  expect(JSON.parse(String(init?.body))).toEqual({
    classId,
    courseId,
    branchId: cls.branchId,
    packageId: cls.packageId,
  });
  const [sql, args] = h.query.mock.calls[1];
  expect(sql).toContain("revoked_at IS NULL");
  expect(sql).not.toContain("ends_at");
  expect(args).toEqual([courseId, "lists", cls.branchId, cls.packageId, classId, run.classRunId]);
});
it.each(
  [[], [slot, slot], [{ ...slot, package_id: randomUUID() }], [{ ...slot, id: null }]].map((rows) => ({ rows })),
)("rejects missing, duplicate, corrupt slot %#", async ({ rows }) => {
  const h = setup(rows);
  h.proof();
  await expect((await h.owner()).selected(target)).rejects.toThrow();
});
it.each([
  { id: randomUUID() },
  { courseId: randomUUID() },
  { teacherId: null },
  { selfPaced: true },
  { status: "CANCELLED" },
  { version: 6 },
])("blocks invalid class before disclosing internal credential %#", async (fields) => {
  const h = setup();
  h.send({ ...cls, ...fields });
  await expect((await h.owner()).preflight(target)).rejects.toThrow();
  expect(h.fetcher).toHaveBeenCalledTimes(1);
});
it.each([
  { classId: randomUUID() },
  { branchId: randomUUID() },
  { courseId: randomUUID() },
  { packageId: randomUUID() },
  { version: 8 },
  { status: "IN_PROGRESS" },
  { selfPaced: true },
  { classRunId: "00000000-0000-1000-8000-000000000000" },
  { readAt: new Date(0).toISOString() },
  { readAt: "2099-01-01T00:00:00.000Z" },
])("rejects owner mismatch, stale or future %#", async (patch) => {
  const h = setup();
  h.proof(patch);
  await expect((await h.owner()).preflight(target)).rejects.toThrow();
});
it.each(["teacherId", "branchId", "packageId", "classRunId", "status", "version", "unchanged"])(
  "re-reads authority under lock on %s",
  async (key) => {
    const h = setup();
    h.proof();
    const { authorize, requested } = await (await h.owner()).preflight(target);
    const change =
      key === "unchanged"
        ? {}
        : { [key]: key === "status" ? "IN_PROGRESS" : key === "version" ? 8 : randomUUID() };
    h.proof(key === "teacherId" ? {} : change, key === "classRunId" ? {} : change);
    const value = await authorize({} as PoolClient, {
      actorId,
      courseId,
      courseCode: code,
      lessonKey: "lists",
      requestedTarget: requested,
    }).catch(() => null);
    if (key === "unchanged")
      expect(value).toEqual({ ...requested, courseId, branchId: cls.branchId, packageId: cls.packageId });
    else expect(value).toBeNull();
    expect(h.fetcher.mock.calls.length).toBeGreaterThanOrEqual(3);
  },
);
it("rejects unavailable owner without retrying manual", async () => {
  const h = setup();
  h.fetcher.mockRejectedValueOnce(new DOMException("Timeout", "TimeoutError"));
  await expect((await h.owner()).preflight(target)).rejects.toThrow("Class service unavailable");
  expect(h.fetcher.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  expect(h.fetcher).toHaveBeenCalledTimes(1);
});
