import { describe, it, expect, vi } from "vitest";
import { lessonPracticeRequestSchema } from "@spacex/contracts/dist/lesson-actions.js";
import { studentPracticeBlockSchema } from "@spacex/contracts/dist/lesson-blocks.js";
import {
  loadOwnerPractice,
  preparePracticeRequest,
  practiceReducer,
  cleared,
  activeConfig,
} from "./practice-owner";
const now = 1700000000000,
  iso = (n: number) => new Date(n).toISOString(),
  parent = iso(now + 45000);
const block = studentPracticeBlockSchema.parse({
  schemaVersion: 1,
  id: "f62aecc4-c2e7-4c3d-b167-6b52478efde2",
  kind: "practice",
  engine: "monty-python",
  engineVersion: "1.7.0",
  task: "In tổng hai số",
});
const request = lessonPracticeRequestSchema.parse({
  courseCode: "DEMO-PYTHON",
  lessonId: "lists",
  releaseId: "f62aecc4-c2e7-4c3d-b167-6b52478efde3",
  revision: 2,
  selection: { scope: "manual" },
  blockId: block.id,
});
const config = {
  ...request,
  schemaVersion: 1,
  engine: block.engine,
  engineVersion: block.engineVersion,
  starter: "print(1+2)",
  datasetId: "demo-csv-dang-ky-v1",
  publicChecks: [[3]],
  validUntil: iso(now + 30000),
};
const response = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const fake = (data: unknown, status = 200) => vi.fn(async () => response(data, status));
const ac = () => new AbortController();
const load = (reply = fake({ data: config }), p = parent, s = ac().signal) =>
  loadOwnerPractice(request, block, p, s, block.id, reply as unknown as typeof fetch, () => now);
describe("owner API exact DTO", () => {
  it("prepares strict flat request", () =>
    expect(
      preparePracticeRequest(
        { ...request, blockId: undefined } as unknown as Omit<typeof request, "blockId">,
        block,
      ),
    ).toEqual(request));
  it("uses only endpoint flat metadata, same-origin, no-store, abort signal (no draft)", async () => {
    const f = fake({ data: config }),
      signal = ac().signal;
    const r = await load(f, parent, signal);
    expect(r.kind).toBe("ready");
    expect(f).toHaveBeenCalledWith(
      "/api/student-library/lesson/practice",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        signal,
        headers: { "content-type": "application/json", "x-lesson-account": block.id },
        body: JSON.stringify(request),
        redirect: "error",
      }),
    );
  });
  it("uses minimum expiry", async () => {
    const early = await load(fake({ data: config }), iso(now + 5000));
    expect(early).toMatchObject({ kind: "ready", expiresAtMs: now + 5000 });
    const late = await load();
    expect(late).toMatchObject({ kind: "ready", expiresAtMs: now + 30000 });
  });
  it.each([401, 403])("auth %s denied", async (code) =>
    expect(await load(fake({}, code))).toEqual({ kind: "denied" }),
  );
  it("409 stale only", async () => expect(await load(fake({}, 409))).toEqual({ kind: "stale" }));
  it.each([404, 500, 503])("%s unavailable no grant", async (code) =>
    expect(await load(fake({}, code))).toEqual({ kind: "unavailable" }),
  );
  it.each([
    { courseCode: "DEMO-SQL" },
    { lessonId: "loops" },
    { releaseId: "f62aecc4-c2e7-4c3d-b167-6b52478efde4" },
    { revision: 3 },
    { blockId: "f62aecc4-c2e7-4c3d-b167-6b52478efde4" },
    { selection: { scope: "enrollment", enrollmentId: "f62aecc4-c2e7-4c3d-b167-6b52478efde5" } },
    { engine: "sqlite-wasm", engineVersion: "3.55.0-build1", datasetId: "demo-orders-v1" },
  ])("different scope/engine rejected %o", async (patch) =>
    expect(await load(fake({ data: { ...config, ...patch } }))).toEqual({ kind: "stale" }),
  );
  it.each([
    { permissionValid: true },
    { unknown: "x" },
    { starter: " " },
    { starter: "ế".repeat(3000) },
    { publicChecks: [{ id: 1 }] },
    { engineVersion: "1.6.0" },
    { datasetId: "demo-orders-v1" },
  ])("strict schema denies %o", async (patch) =>
    expect(await load(fake({ data: { ...config, ...patch } }))).toEqual({ kind: "unavailable" }),
  );
  it.each([now - 1, now, now + 60001])("invalid parent deadline %s prevents API call", async (t) => {
    const f = fake({ data: config });
    expect(await load(f, iso(t))).toEqual({ kind: "expired" });
    expect(f).not.toHaveBeenCalled();
  });
  it.each([now - 1, now, now + 60001])("invalid server deadline %s clears", async (t) =>
    expect(await load(fake({ data: { ...config, validUntil: iso(t) } }))).toEqual({ kind: "expired" }),
  );
  it("pre-aborted never calls endpoint", async () => {
    const c = ac(),
      f = fake({ data: config });
    c.abort();
    expect(await load(f, parent, c.signal)).toEqual({ kind: "cancelled" });
    expect(f).not.toHaveBeenCalled();
  });
  it("post-response aborted rejects result", async () => {
    const c = ac();
    const f = vi.fn(async () => {
      c.abort();
      return response({ data: config });
    });
    expect(await load(f, parent, c.signal)).toEqual({ kind: "cancelled" });
  });
});
describe("manual RAM state", () => {
  const ready = async () =>
    practiceReducer(cleared("loading", 3), { type: "resolved", request: 3, value: await load(), now });
  it("rejects an attempted runner grant even in an otherwise valid response", async () => {
    expect(await load(fake({ data: { ...config, runnerEnabled: true } }))).toEqual({ kind: "unavailable" });
  });
  it("ready then explicit RAM edit", async () =>
    expect(practiceReducer(await ready(), { type: "edit", draft: "print(42)", now }).draft).toBe("print(42)"));
  it("preserves an edited draft only through a timely refresh, scrubs it on failure or expiry", async () => {
    const first = practiceReducer(await ready(), { type: "edit", draft: "print(42)", now });
    const refreshing = practiceReducer(first, { type: "begin", request: 4, now });
    const value = await load();
    expect(practiceReducer(refreshing, { type: "resolved", request: 4, now, value }).draft).toBe("print(42)");
    expect(
      practiceReducer(refreshing, { type: "resolved", request: 4, now, value: { kind: "unavailable" } }),
    ).toMatchObject({ draft: "", result: null });
    expect(practiceReducer(refreshing, { type: "resolved", request: 4, now: now + 30000, value })).toMatchObject({
      draft: "",
      result: null,
    });
  });
  it("drops the illustration on pause but preserves the current local guide",async()=>{
    const value=await load(fake({data:{...config,datasetId:undefined,checker:{template:"list-sum-average",baseFingerprint:"a".repeat(64)}}}));
    const first=practiceReducer(cleared("loading",1),{type:"resolved",request:1,value,now});
    expect(activeConfig(first,now)?.checker).toBeDefined();
    const paused=practiceReducer({...first,draft:"local"},{type:"pause"});
    expect(activeConfig(paused,now)?.checker).toBeUndefined();
    expect(paused.draft).toBe("local");
  });
  it("strict UTF8 cap", async () =>
    expect(practiceReducer(await ready(), { type: "edit", draft: "ế".repeat(16384), now }).draft).toBe(
      config.starter,
    ));
  it.each(["hidden", "expired", "stale", "denied", "unavailable"] as const)(
    "clear %s wipes config and draft",
    async (kind) =>
      expect(practiceReducer(await ready(), { type: "clear", kind })).toMatchObject({
        kind,
        result: null,
        draft: "",
      }),
  );
  it("stale response cannot replace state", async () =>
    expect(
      practiceReducer(cleared("loading", 5), { type: "resolved", request: 3, value: await load(), now }),
    ).toEqual(cleared("loading", 5)));
  it("fresh deadline protects copy/editor", async () =>
    expect(activeConfig(await ready(), now + 30000)).toBeNull());
  it("503 resolution cannot retain previous draft", async () =>
    expect(
      practiceReducer(cleared("loading", 5), {
        type: "resolved",
        request: 5,
        value: { kind: "unavailable" },
        now,
      }),
    ).toMatchObject({ kind: "unavailable", draft: "", result: null }));
});
