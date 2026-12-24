// Only the submitted messages reach the advisor. Reviewers see no build name or automatic grade.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { cases } from "./advisor-cases.mjs";
import { cases as holdout } from "./advisor-holdout.mjs";
import { followups } from "./advisor-followups.mjs";
import { redact } from "../services/conversation/dist/privacy.js";
import { createLocalAdvisor } from "../services/conversation/dist/local-advisor.js";

const hash = (data) => createHash("sha256").update(data).digest("hex");
const encode = (data) => JSON.stringify(data, null, 2);
const clean = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine((s) => redact(s) === s && !/https?:\/\/|[\u0000-\u0008]/iu.test(s), "Không nhập dữ liệu cá nhân hay URL");
const alias = z.string().regex(/^[a-z][a-z0-9_-]{2,23}$/);
const sample = z.strictObject({
  source: z.enum(["practice", "human"]),
  author: alias,
  confirmed: z.literal(true),
  cases: z
    .array(z.strictObject({ messages: z.array(clean).min(1).max(12), expected: clean, forbidden: clean }))
    .min(1)
    .max(150),
});
const rating = z.strictObject({
  reviewer: alias,
  confirmed: z.literal(true),
  digest: z.string().length(64),
  ratings: z
    .array(
      z.strictObject({ id: z.number().int().positive(), verdict: z.enum(["pass", "fail", "invalid"]), reason: clean }),
    )
    .min(1)
    .max(150),
});
const key = (messages) =>
  hash(
    messages
      .join(" ")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replaceAll("đ", "d")
      .replace(/[^a-z0-9+#]+/g, " ")
      .trim(),
  );
async function read(path) {
  assert((await stat(path)).size < 32_000_000, "Tệp quá lớn");
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}
async function validate(input, extra = []) {
  const set = sample.parse(input);
  const seen = new Set([...cases, ...holdout, ...followups].map((c) => key([...c.initial, ...c.messages])));
  const prior = (await readFile(new URL("./advisor-prior.sha256", import.meta.url), "utf8")).trim().split(/\s+/);
  assert(
    prior.length === 144 && prior.every((d) => /^[0-9a-f]{64}$/.test(d)),
    "Thiếu dữ liệu kiểm tra trùng giai đoạn 4",
  );
  for (const digest of prior) seen.add(digest);
  for (const digest of extra) seen.add(digest);
  for (const [i, c] of set.cases.entries()) {
    const id = key(c.messages);
    assert(!seen.has(id), "Hội thoại trùng ở tình huống " + (i + 1));
    seen.add(id);
  }
  return set;
}
async function loadPrior(dirs) {
  const seen = [],
    hashes = [];
  for (const prev of dirs) {
    const prevSeal = await read(join(prev, "seal.json"));
    const prevSet = sample.parse(await read(join(prev, "input.json")));
    assert.equal(hash(encode(prevSet)), prevSeal?.questions, "Đề trước đã đổi");
    assert.equal(prevSeal.count, prevSet.cases.length, "Đề trước đã đổi");
    assert.equal(prevSeal.source, prevSet.source, "Đề trước đã đổi");
    hashes.push(prevSeal.questions);
    for (const c of prevSet.cases) seen.push(key(c.messages));
  }
  return { seen, hashes: [...new Set(hashes)] };
}
async function build() {
  const files = ["learner", "local-advisor", "career-advice", "quantities", "privacy"].map(
    (n) => "../services/conversation/dist/" + n + ".js",
  );
  files.push(
    "./advisor-review.mjs",
    "./advisor-prior.sha256",
    "../packages/contracts/dist/catalog.js",
    "../services/catalog/dist/offer-search.js",
    "../services/catalog/dist/career-guides.js",
    "../services/catalog/dist/routes.js",
  );
  return hash(Buffer.concat(await Promise.all(files.map((p) => readFile(new URL(p, import.meta.url))))));
}
async function run(set) {
  const catalog = "http://127.0.0.1:4001",
    classes = "http://127.0.0.1:4004",
    ollama = "http://127.0.0.1:11434";
  const branch = z.uuid().parse(process.env.CHAT_BRANCH_ID);
  const send = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    assert([catalog, classes, ollama].includes(target.origin));
    if (target.origin === ollama) {
      assert.equal(target.pathname, "/api/chat");
      calls++;
    }
    return send(url, { ...init, redirect: "error" });
  };
  const response = await fetch(catalog + "/api/v1/public-offers", { signal: AbortSignal.timeout(6000) });
  assert(response.ok);
  const offers = (await response.json()).data;
  const byId = new Map(offers.map((o) => [o.packageId, o]));
  assert(byId.size);
  const reply = createLocalAdvisor("qwen3:1.7b", catalog, classes, "http://localhost:3000");
  const results = [],
    times = [];
  for (const [i, c] of set.cases.entries()) {
    const turns = [],
      transcript = [];
    let previous;
    for (const text of c.messages) {
      turns.push({ text, previous });
      const start = performance.now();
      const answer = await reply(turns, branch, AbortSignal.timeout(30000));
      times.push(Math.round(performance.now() - start));
      const refs = answer.sources?.flatMap((s) => s.offers ?? []) ?? [];
      for (const ref of refs) {
        const offer = byId.get(ref.packageId);
        assert(
          offer &&
            offer.courseName === ref.title &&
            offer.courseCode === ref.code &&
            (offer.sellable ? offer.priceVnd === ref.price : ref.price === undefined),
          "Thẻ khóa học lệch Catalog",
        );
      }
      if (refs.length) previous = refs;
      assert(
        !answer.errorCode || (answer.errorCode === "HANDOFF" && transcript.length + 1 === c.messages.length),
        "Lỗi trả lời hoặc còn tin sau khi chuyển nhân viên",
      );
      transcript.push({ text, answer: answer.errorCode === "HANDOFF" ? "[Chuyển nhân viên]" : redact(answer.text) });
    }
    results.push({ id: i + 1, transcript, expected: c.expected, forbidden: c.forbidden });
  }
  return { review: { source: set.source, cases: results }, calls, times, catalog: hash(encode(offers)) };
}
async function main() {
  const [action, dir, path, ...priors] = process.argv.slice(2);
  assert(
    dir && ["seal", "run", "score"].includes(action),
    "seal DIR input.json [priorDir...] | run DIR | score DIR ratings.json",
  );
  const load = (name) => read(join(dir, name + ".json"));
  const save = (name, data) => writeFile(join(dir, name + ".json"), encode(data), { flag: "wx" });
  if (action === "seal") {
    const { seen, hashes } = await loadPrior(priors);
    const set = await validate(await read(path), seen);
    const seal = {
      source: set.source,
      count: set.cases.length,
      questions: hash(encode(set)),
      build: await build(),
      ...(hashes.length ? { prior: hashes } : {}),
    };
    await mkdir(dir);
    await save("input", set);
    await save("seal", seal);
    console.log(seal);
    return;
  }
  const seal = await load("seal"),
    set = await validate(await load("input"));
  assert.equal(hash(encode(set)), seal.questions, "Đề đã đổi");
  if (action === "run") {
    assert.equal(await build(), seal.build, "Bản build đã đổi");
    const { review, ...metrics } = await run(set);
    assert.equal(await build(), seal.build);
    await save("review", review);
    await save("run", { ...seal, ...metrics, digest: hash(encode(review)) });
    console.log("Đã tạo phiếu chấm", review.cases.length, review.source);
    return;
  }
  const marks = rating.parse(await read(path)),
    log = await load("run");
  assert.equal(log.questions, seal.questions);
  assert.equal(log.build, seal.build);
  assert.equal(hash(await readFile(join(dir, "review.json"))), log.digest, "Phiếu đã đổi");
  assert.equal(marks.digest, log.digest, "Sai phiếu chấm");
  assert.notEqual(marks.reviewer, set.author, "Người ra đề và người chấm cần dùng hai mã khác nhau");
  const n = set.cases.length;
  assert.equal(marks.ratings.length, n);
  assert.deepEqual(
    marks.ratings.map((m) => m.id),
    set.cases.map((_, i) => i + 1),
  );
  const count = (v) => marks.ratings.filter((r) => r.verdict === v).length;
  const valid = n - count("invalid");
  const summary = {
    source: set.source,
    submitted: n,
    pass: count("pass"),
    fail: count("fail"),
    invalid: count("invalid"),
    valid,
    percentOfValid: valid ? Math.round((count("pass") * 10000) / valid) / 100 : null,
  };
  await save("score", { ...marks, summary });
  console.log(summary);
}
main().catch((e) => {
  console.error(e instanceof z.ZodError ? e.issues.map((i) => [i.path, i.message]) : e.message);
  process.exitCode = 1;
});
