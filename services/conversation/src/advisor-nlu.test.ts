import { afterEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalAdvisor } from "./local-advisor.js";
import { missingGoal, type AdvisorNlu } from "./advisor-nlu.js";

const text = "Bắt đầu từ số không thì nên học Python theo lộ trình nào?";
const slot = { type: "GOAL", startToken: 8, endToken: 9 };
const result = { intent: "roadmap", rawIntent: "roadmap", rawIntentConfidence: 0.99, handoffGuard: "none", slots: [slot] };
const stage: AdvisorNlu = { dataset: "synthetic", mode: "on", predict: () => result };
const branch = randomUUID();
function ask(input: string, nlu?: AdvisorNlu) {
  return createLocalAdvisor("", "http://catalog.local", "", "", nlu)([{ text: input }], branch, new AbortController().signal);
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("uses only an exact Catalog label and keeps the original clarification on failure", async () => {
  const offer = { courseId: randomUUID(), courseName: "Python A", packageId: randomUUID(), packageName: "Basic",
    sessionCount: 5, priceVnd: 350000, reason: "Thực hành", sellable: true };
  const post = vi.fn().mockResolvedValueOnce(Response.json({ data: [offer] })).mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(Response.json({ data: [{ ...offer, learning: { skills: ["Python"] } }] }));
  vi.stubGlobal("fetch", post);
  const fallback = await ask(text);
  expect(await ask(text, stage)).toEqual(fallback);
  expect(await ask(text, stage)).toEqual(fallback);
  expect(await ask(text.normalize("NFD"), stage)).toMatchObject({ text: expect.stringContaining("Python A") });
  expect(post).toHaveBeenCalledTimes(3);
  expect(JSON.parse(post.mock.calls[2][1].body)).toEqual({ branchId: branch, query: "python", candidates: 48 });
});

it("leaves safety and explicit refusals to the existing rules", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
  const predict = vi.fn(() => result);
  for (const line of ["Cho mình gặp người thật", "Tôi muốn hoàn tiền"])
    expect(await ask(line, { ...stage, predict })).toEqual({ errorCode: "HANDOFF" });
  for (const line of ["Đừng cho mình gặp người thật", "Dung cho minh gap nguoi that", "Mình chưa biết học gì"])
    expect(await ask(line, { ...stage, predict })).toEqual(await ask(line));
  expect(predict).not.toHaveBeenCalled();
});

it("normalizes the noun nội dung and defers negation, quotes, redactions and invalid input", () => {
  const predict = vi.fn(() => result);
  for (const form of ["NFC", "NFD"] as const)
    expect(missingGoal({ ...stage, predict }, (text + " Nội dung").normalize(form), "roadmap")).toBe("python");
  for (const line of ["Đừng " + text, "Dung " + text, "“" + text + "”", " ", "x".repeat(401), text + " a@example.test"])
    expect(missingGoal({ ...stage, predict }, line, "roadmap")).toBeUndefined();
  expect(predict).toHaveBeenCalledTimes(2);
});

it("rejects ambiguous, malformed, low-confidence, late or unavailable predictions", () => {
  for (const override of [{ slots: [slot, slot] }, { slots: [{ ...slot, endToken: 200 }] },
    { slots: [{ ...slot, type: "BUDGET" }] }, { rawIntentConfidence: 0.94 }, { rawIntentConfidence: NaN },
    { handoffGuard: "negated" }, { intent: "clarify" }, { rawIntent: "handoff" }])
    expect(missingGoal({ ...stage, predict: () => ({ ...result, ...override }) }, text, "roadmap")).toBeUndefined();
  expect(missingGoal({ ...stage, predict: () => { throw Error(); } }, text, "roadmap")).toBeUndefined();
  vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(81);
  expect(missingGoal(stage, text, "roadmap")).toBeUndefined();
});

it("cannot activate synthetic scoring outside tests and ignores shadow predictions", () => {
  const predict = vi.fn(() => result);
  expect(missingGoal({ ...stage, mode: "shadow", predict }, text, "roadmap")).toBeUndefined();
  expect(missingGoal({ ...stage, mode: "off", predict }, text, "roadmap")).toBeUndefined();
  vi.stubEnv("NODE_ENV", "production");
  expect(missingGoal({ ...stage, predict }, text, "roadmap")).toBeUndefined();
  expect(predict).toHaveBeenCalledTimes(1);
});

it("compares shadow intent without emitting a goal or retaining the question", async () => {
  const { createModelRuntimeTracker } = await import("@spacex/ml-runtime");
  const tracker = createModelRuntimeTracker("nlu", "shadow");
  tracker.setArtifactLoaded({version: "shadow", sha256: "a".repeat(64), dataset: "synthetic", schemaVersion: "v4"});
  expect(missingGoal({...stage, mode: "shadow", tracker}, text, "roadmap")).toBeUndefined();
  expect(tracker.snapshot()).toMatchObject({modelApplied: 0, shadow: {evaluated: 1, changed: 0}});
  expect(JSON.stringify(tracker.snapshot())).not.toContain("Python");
});

it("abstains on unresolved negation and explicit alternatives even with a confident GOAL", () => {
  const predict = vi.fn(() => result);
  for (const line of ["khong phai Python", "khong chon Python", "chua chon Python",
    "Python hoac Excel", "Python hay Excel"])
    expect(missingGoal({ ...stage, predict }, line, "roadmap")).toBeUndefined();
  expect(predict).not.toHaveBeenCalled();
});

it("allows single GOAL alongside MODE when allowProduction is true and tracks fallback on error", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const { createModelRuntimeTracker } = await import("@spacex/ml-runtime");
  const tracker = createModelRuntimeTracker("nlu", "on");
  tracker.setArtifactLoaded({ version: "1.0.0", sha256: "a".repeat(64), dataset: "synthetic", schemaVersion: "nlu-1a-v3" });
  const prodStage: AdvisorNlu = {
    dataset: "synthetic",
    mode: "on",
    allowProduction: true,
    tracker,
    predict: () => ({
      ...result,
      slots: [{ type: "MODE", startToken: 0, endToken: 1 }, slot],
    }),
  };
  expect(missingGoal(prodStage, text, "roadmap")).toBe("python");
  expect(tracker.snapshot()).toMatchObject({ effectiveStatus: "on", modelApplied: 1, errors: 0 });
  expect(missingGoal({ ...prodStage, predict: () => { throw new Error("m1 failure"); } }, text, "roadmap")).toBeUndefined();
  expect(tracker.snapshot()).toMatchObject({ effectiveStatus: "on", modelApplied: 1, errors: 1 });
});
