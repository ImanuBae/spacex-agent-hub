import { describe, it, expect } from "vitest";
import { createLessonBase } from "@spacex/contracts/dist/lesson-base.server.js";
import { studentLessons } from "@spacex/contracts/dist/lesson-source.js";
import { authorLessonViewV1Schema, toStudentLessonView } from "@spacex/contracts/dist/lesson-blocks.js";
import { evaluateFixedPractice, UI_NOTICE, parseNumbers } from "./practice-checker";
const now = 1700000000000;
const id = (n: number) => "00000000-0000-4000-8000-" + n.toString().padStart(12, "0");
function fixture(kind: "python" | "sql" = "python") {
  const courseCode = kind === "python" ? "DEMO-PYTHON" : "DEMO-SQL",
    lessonId = kind === "python" ? "lists" : "select";
  const base = createLessonBase(
    courseCode,
    studentLessons(courseCode)!.lessons.find((l) => l.id === lessonId)!,
    { source: "legacy" },
  ).baseSnapshot;
  const engine = kind === "python" ? ("monty-python" as const) : ("sqlite-wasm" as const),
    engineVersion = kind === "python" ? "1.7.0" : "3.55.0-build1";
  const block = {
    schemaVersion: 1,
    id: id(1),
    kind: "practice",
    published: true,
    engine,
    engineVersion,
    task: "Synthetic demo",
    starter: "do not execute",
    publicChecks: [[123]],
  };
  const view = toStudentLessonView(
    authorLessonViewV1Schema.parse({
      ...base,
      releaseId: id(2),
      revision: 1,
      blocks: [...base.blocks, block],
    }),
  );
  const expected = {
    courseCode,
    lessonId,
    releaseId: id(2),
    revision: 1,
    selection: { scope: "manual" as const },
    blockId: id(1),
  };
  const config = {
    checker: {
      template: kind === "python" ? "list-sum-average" : "filter-sort-demo",
      baseFingerprint: view.baseRef.contentFingerprint,
    },
    schemaVersion: 1,
    ...expected,
    engine,
    engineVersion,
    starter: "do not execute",
    publicChecks: [[123]],
    validUntil: new Date(now + 30000).toISOString(),
  };
  const ctx = {
    view,
    expected,
    accountId: id(3),
    boundAccountId: id(3),
    parentValidUntil: new Date(now + 50000).toISOString(),
    active: true,
    documentVisible: true,
    now,
  };

  return { config, ctx };
}
const nums = { kind: "list-sum-average", numbers: [3, 5, 2] };
describe("exact P6b owner and view", () => {
  it("requires explicit approval and describes the limits", () => {
    const f = fixture();
    expect(UI_NOTICE).toContain("Không chạy Python/SQL");
    expect(evaluateFixedPractice({ ...f.config, checker: undefined }, f.ctx, nums)).toEqual({
      ok: false,
      reason: "unapproved",
    });
  });
  it("rejects a different base or a too-long proof", () => {
    const f = fixture();
    const checker = { ...f.config.checker, baseFingerprint: "a".repeat(64) };
    expect(evaluateFixedPractice({ ...f.config, checker }, f.ctx, nums)).toEqual({
      ok: false,
      reason: "unapproved",
    });
    expect(
      evaluateFixedPractice({ ...f.config, validUntil: new Date(now + 60001).toISOString() }, f.ctx, nums),
    ).toEqual({ ok: false, reason: "expired" });
  });
  it("parses only bounded comma-separated decimal integers", () => {
    expect(parseNumbers(" 3, 5, -2, 4 ")).toEqual([3, 5, -2, 4]);
    for (const t of ["", "1e3", "1,,2", "3.14", "1,", "print(1)", "0x20", "0".repeat(161)])
      expect(parseNumbers(t)).toEqual([]);
  });
  it.each([
    { courseCode: "DEMO-SQL" },
    { lessonId: "loops" },
    { revision: 2 },
    { releaseId: id(4) },
    { blockId: id(4) },
    { selection: { scope: "enrollment", enrollmentId: id(4) } },
    { engine: "sqlite-wasm", engineVersion: "3.55.0-build1" },
  ])("reject wrong scope %o", (patch) => {
    const f = fixture();
    expect(evaluateFixedPractice({ ...f.config, ...patch }, f.ctx, nums)).toEqual({
      ok: false,
      reason: "scope",
    });
  });
  it.each([{ accountId: id(4) }, { active: false }, { documentVisible: false }])(
    "inactive or owner mismatch %o",
    (patch) => {
      const f = fixture();
      expect(evaluateFixedPractice(f.config, { ...f.ctx, ...patch }, nums)).toEqual({
        ok: false,
        reason: "scope",
      });
    },
  );
  it("expires if parent or server proof expired", () => {
    const f = fixture();
    expect(evaluateFixedPractice(f.config, { ...f.ctx, now: now + 31000 }, nums)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(
      evaluateFixedPractice(f.config, { ...f.ctx, parentValidUntil: new Date(now).toISOString() }, nums),
    ).toEqual({ ok: false, reason: "expired" });
  });
  it("unknown template config field rejected", () => {
    const f = fixture();
    expect(evaluateFixedPractice({ ...f.config, templateId: "list-sum-average" }, f.ctx, nums)).toEqual({
      ok: false,
      reason: "scope",
    });
  });
});
describe("bounded deterministic educational math, not code", () => {
  it("sum/average actual", () => {
    const f = fixture();
    expect(evaluateFixedPractice(f.config, f.ctx, nums)).toEqual({
      ok: true,
      kind: "list-sum-average",
      sum: 10,
      average: 10 / 3,
      count: 3,
    });
  });
  it("starter and authored public checks are not evaluated", () => {
    const f = fixture();
    expect(
      evaluateFixedPractice(
        { ...f.config, starter: "throw new Error()", publicChecks: [[999]] },
        f.ctx,
        nums,
      ),
    ).toMatchObject({ ok: true, sum: 10 });
  });
  it.each(
    [[], [1.2], [Infinity], [NaN], ["1"], [true], [10001], Array(21).fill(1)].map((numbers) => ({ numbers })),
  )("invalid numeric input %o", ({ numbers }) => {
    const f = fixture();
    expect(evaluateFixedPractice(f.config, f.ctx, { kind: "list-sum-average", numbers })).toEqual({
      ok: false,
      reason: "input",
    });
  });
  it("reject free text/extra properties", () => {
    const f = fixture();
    expect(evaluateFixedPractice(f.config, f.ctx, "print(1)")).toEqual({ ok: false, reason: "input" });
    expect(evaluateFixedPractice(f.config, f.ctx, { ...nums, code: "print(1)" })).toEqual({
      ok: false,
      reason: "input",
    });
  });
  it("max bounded negative numeric range", () => {
    const f = fixture();
    expect(
      evaluateFixedPractice(f.config, f.ctx, { kind: "list-sum-average", numbers: Array(20).fill(-10000) }),
    ).toMatchObject({ ok: true, sum: -200000, average: -10000, count: 20 });
  });
  it("fixed SQL rows actual ascending and descending", () => {
    const f = fixture("sql");
    expect(
      evaluateFixedPractice(f.config, f.ctx, { kind: "filter-sort-demo", track: "SQL", sort: "asc" }),
    ).toEqual({
      ok: true,
      kind: "filter-sort-demo",
      rows: [
        { name: "Bình", track: "SQL" },
        { name: "Chi", track: "SQL" },
      ],
    });
    expect(
      evaluateFixedPractice(f.config, f.ctx, { kind: "filter-sort-demo", track: "SQL", sort: "desc" }),
    ).toMatchObject({
      rows: [
        { name: "Chi", track: "SQL" },
        { name: "Bình", track: "SQL" },
      ],
    });
  });
  it("SQL injection-like input denied without evaluating", () => {
    const f = fixture("sql");
    expect(
      evaluateFixedPractice(f.config, f.ctx, {
        kind: "filter-sort-demo",
        track: "SQL'; DROP TABLE",
        sort: "asc",
      }),
    ).toEqual({ ok: false, reason: "input" });
  });
  it("refuses approved dataset requiring different semantics", () => {
    const f = fixture("sql");
    const datasetId = "demo-orders-v1" as const;
    expect(
      evaluateFixedPractice({ ...f.config, datasetId }, f.ctx, {
        kind: "filter-sort-demo",
        track: "SQL",
        sort: "asc",
      }),
    ).toEqual({ ok: false, reason: "scope" });
  });
});
