// Generate once, set the scoring rules before implementation, and keep the two runs separate.
import { createHash, randomInt } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { advise } from "../services/conversation/dist/local-advisor.js";
import { cases } from "./advisor-cases.mjs";
import { cases as prior } from "./advisor-holdout.mjs";
import { followups } from "./advisor-followups.mjs";

const [dir, action] = process.argv.slice(2);
assert(dir && ["prepare", "before", "after"].includes(action));
const catalog = "http://127.0.0.1:4001";
const branch = process.env.CHAT_BRANCH_ID;
assert(branch);
const request = globalThis.fetch;
globalThis.fetch = (url, init) => {
  assert([catalog, "http://127.0.0.1:11434"].includes(new URL(url).origin));
  return request(url, { ...init, redirect: "error" });
};
const offers = (await (await fetch(catalog + "/api/v1/public-offers")).json()).data;
const map = new Map(offers.map((o) => [o.packageId, o]));
const tracks = [...new Set(offers.flatMap((o) => o.learning?.tracks?.map((t) => t.name) ?? []))].sort();
assert(tracks.length >= 2);
// One batch covers at most eight distinct tracks per intent.
const sample = tracks.slice(0, 8);
const hash = (text) => createHash("sha256").update(text).digest("hex");
const save = (name, data) => writeFile(dir + "/" + name, JSON.stringify(data, null, 2), { flag: "wx" });
const groups = {
  fit: "Hỏi mình nên làm những công việc gì và có phù hợp với hướng này không",
  project: "Xin một dự án tự luyện cụ thể để làm portfolio kèm tiêu chí tự đánh giá",
  reason:
    "Thắc mắc tại sao tư vấn viên khuyên học khóa đầu tiên của lộ trình trước các khóa khác. Mỗi câu phải là một câu hỏi về lý do.",
  thanks: "Cảm ơn vì lời khuyên, kết thúc cuộc trò chuyện, không hỏi thêm",
  compare: "Hỏi nên chọn hướng nào trong hai hướng vừa nhắc, muốn biết sự khác biệt",
  pace: "Học viên báo mình có thể dành XX giờ mỗi tuần để học. Mỗi câu có chữ học và cụm XX giờ mỗi tuần.",
};
const norm = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
if (action === "prepare") {
  const rows = [];
  const used = new Set([...cases, ...prior, ...followups].map((c) => norm([...c.initial, ...c.messages].join(" "))));
  for (const [kind, instruction] of Object.entries(groups)) {
    const res = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(120000),
      body: JSON.stringify({
        model: "qwen3:1.7b",
        stream: false,
        think: false,
        options: { num_thread: 4, temperature: 0.85, num_ctx: 2048, num_predict: 520, seed: randomInt(1000000) },
        format: {
          type: "object",
          properties: { lines: { type: "array", items: { type: "string" }, minItems: 8, maxItems: 8 } },
          required: ["lines"],
        },
        messages: [
          {
            role: "user",
            content:
              "Viết 8 cách nhắn khác nhau của học viên Việt Nam trong cuộc trò chuyện với tư vấn viên. Mỗi câu dưới 20 từ, đời thường, có thể viết tắt, không trả lời thay tư vấn viên. Không ghi tên ngành hay khóa cụ thể, không số thứ tự. Ý định: " +
              instruction,
          },
        ],
      }),
    });
    assert(res.ok);
    const variants = JSON.parse((await res.json()).message.content).lines;
    assert(variants.length >= sample.length);
    for (const [i, name] of sample.entries()) {
      const other = tracks[(i + randomInt(1, tracks.length)) % tracks.length];
      const hours = randomInt(3, 15);
      const question = variants[i]
        .trim()
        .replace(/^(?:Câu )?\d+[.):]\s*/iu, "")
        .replaceAll("XX", String(hours));
      const initial =
        kind === "compare" ? "Mình phân vân giữa " + name + " và " + other : "Mình muốn có lộ trình " + name;
      const messages = [initial, question];
      const key = norm(messages.join(" "));
      assert(question && question.length <= 500 && !used.has(key));
      used.add(key);
      rows.push({ kind, name, other, hours, messages });
    }
  }
  await save("blind.json", rows);
  const digest = hash(await readFile(dir + "/blind.json"));
  await save("seal.json", { digest, runner: hash(await readFile(new URL(import.meta.url))), count: rows.length });
  console.log("sealed", rows.length, digest);
} else {
  const bytes = await readFile(dir + "/blind.json");
  const seal = JSON.parse(await readFile(dir + "/seal.json", "utf8"));
  assert.equal(seal.digest, hash(bytes));
  assert.equal(seal.runner, hash(await readFile(new URL(import.meta.url))));
  const rows = [];
  for (const { kind, name, other, hours, messages } of JSON.parse(bytes)) {
    const turns = [];
    let previous, first, reply;
    for (const text of messages) {
      turns.push({ text, previous });
      reply = await advise(turns, branch, catalog, "", AbortSignal.timeout(10000));
      previous = reply?.sources?.[0]?.offers ?? [];
      first ??= previous;
    }
    const text = reply?.text ?? "",
      q = norm(text);
    const relevant = previous.some((o) => map.get(o.packageId)?.learning?.tracks?.some((t) => t.name === name));
    const grounded = previous.every((o) => {
      const live = map.get(o.packageId);
      return (
        live?.courseCode === o.code &&
        live?.courseName === o.title &&
        (live.sellable ? live.priceVnd === o.price : o.price === undefined)
      );
    });
    const named = q.includes(norm(name));
    const pass =
      grounded &&
      !!text &&
      {
        fit: named && /phu hop|hop voi|neu ban thich/.test(q) && /thu thach|can nhac|danh doi|kho o|tro ngai/.test(q),
        project: named && /du an|san pham|portfolio/.test(q) && /tieu chi|tu kiem tra|dat khi|kiem chung/.test(q),
        reason:
          !!first?.length && q.includes(norm(first[0].title)) && /vi |giup |de ban/.test(q) && previous.length <= 1,
        thanks: /cam on|rat vui|chuc|khong co gi|co gi dau/.test(q) && previous.length === 0 && !text.includes("?"),
        compare: named && q.includes(norm(other)) && /neu |chon |khac nhau|thich/.test(q),
        pace: relevant && text.includes(hours + " giờ/tuần"),
      }[kind];
    rows.push({ kind, name, question: messages[1], grounded, pass: !!pass, text });
  }
  await save(action + ".json", rows);
  console.log("scored", rows.length);
}
