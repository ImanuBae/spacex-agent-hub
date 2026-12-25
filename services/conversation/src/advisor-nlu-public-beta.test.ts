import { afterEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createPublicCatalogNluBeta } from "./advisor-nlu.js";
import { createPinnedPublicCatalogNluBeta } from "./advisor-nlu-real.js";
import { createLocalAdvisor } from "./local-advisor.js";

const question = "Bắt đầu từ số không thì nên học Python theo lộ trình nào?";
const path = process.env.M1_SYNTHETIC_ARTIFACT_DIR;
const branch = randomUUID();
const signal = new AbortController().signal;
const baseline = createLocalAdvisor("", "http://catalog.local", "", "");
const offer = { courseId: randomUUID(), courseName: "Python A", packageId: randomUUID(), packageName: "Basic",
  sessionCount: 5, priceVnd: 350000, reason: "Synthetic only", sellable: true, learning: { skills: ["Python"] } };
const rejected = [question + " Tên tôi là An", question + " 0901234567", "email@example.test " + question,
  "không " + question, question.replace("Python", "Python hoặc SQL"), question.replace("Python", "tên riêng bất kỳ"),
  question.replace("Python", "Python @demo"), question.replace("?", "")];
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("runs a canonical public constant only, rejects arbitrary text before the scorer", () => {
  const predict = vi.fn(() => null);
  const beta = createPublicCatalogNluBeta(predict);
  for (const text of rejected) expect(beta.suggest(text)).toBeUndefined();
  expect(predict).not.toHaveBeenCalled();
  beta.suggest(question.toUpperCase().normalize("NFD"));
  expect(predict).toHaveBeenCalledExactlyOnceWith(question);
});

it("explicit server flag and exact artifact path are mandatory", async () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(await createPinnedPublicCatalogNluBeta(false, path)).toBeUndefined();
  expect(await createPinnedPublicCatalogNluBeta(true)).toBeUndefined();
  expect(await createPinnedPublicCatalogNluBeta(true, "missing-artifact")).toBeUndefined();
});

it.skipIf(!path)("actual pinned production-mode scorer asks an owner-verified first-turn confirmation, never selects an offer", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const beta = await createPinnedPublicCatalogNluBeta(true, path);
  expect(beta).toBeDefined();
  expect(beta?.suggest(question)).toBe("Python");
  const advisor = createLocalAdvisor("", "http://catalog.local", "", "", undefined, beta);
  const post = vi.fn().mockResolvedValueOnce(Response.json({data:[offer]}));
  vi.stubGlobal("fetch", post);
  const actual = await advisor([{text:question}],branch,signal);
  expect(actual).toEqual({text:"Bạn muốn học Python? Hãy nhắn “Mình muốn học Python” để xác nhận.",sources:[]});
  expect(post).toHaveBeenCalledTimes(1);
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({branchId:branch,query:"python",candidates:48});
});

it.skipIf(!path)("unknown owner evidence, outage, further turns, refusals and handoff retain baseline", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const beta = await createPinnedPublicCatalogNluBeta(true, path);
  expect(beta).toBeDefined();
  const advisor = createLocalAdvisor("", "http://catalog.local", "", "", undefined, beta);
  const ordinary = await baseline([{text:question}],branch,signal);
  const post = vi.fn().mockResolvedValueOnce(Response.json({data:[{...offer,learning:{skills:["Other"]}}]}))
    .mockResolvedValueOnce(Response.json({data:[{...offer,sellable:false}]})).mockRejectedValueOnce(Error("unavailable"));
  vi.stubGlobal("fetch", post);
  for (let i=0;i<3;i++) expect(await advisor([{text:question}],branch,signal)).toEqual(ordinary);
  expect(post).toHaveBeenCalledTimes(3);
  for (const text of ["xin gap nhan vien", "toi muon hoan tien", "khong muon gap nhan vien"])
    expect(await advisor([{text}],branch,signal)).toEqual(await baseline([{text}],branch,signal));
  // A multi-turn thread may contain prior personal data; beta is not invoked.
  const watch = vi.fn(beta!.suggest);
  const multi = createLocalAdvisor("", "http://catalog.local", "", "", undefined, {suggest:watch});
  await multi([{text:"xin chao"},{text:question}],branch,signal);
  expect(watch).not.toHaveBeenCalled();
});