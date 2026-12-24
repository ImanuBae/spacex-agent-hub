// Loopback-only acceptance. No real learner data or chat history is used.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import pg from "pg";
import { interpret } from "../services/conversation/dist/learner.js";
import { advise } from "../services/conversation/dist/local-advisor.js";
import { searchPublicOffers } from "../services/catalog/dist/offer-search.js";
import { offerDocumentHash } from "../services/catalog/dist/offer-embeddings.js";

const config = (service) => parseEnv(readFileSync("services/" + service + "/.env", "utf8"));
const connectionString = config("catalog").DATABASE_URL;
assert.equal(new URL(connectionString).hostname, "127.0.0.1");
const branchId = config("conversation").CHAT_BRANCH_ID;
const pool = new pg.Pool({ connectionString });
const chat = "qwen3:1.7b";
const embed = "http://127.0.0.1:56474";
const catalog = "http://127.0.0.1:4001";
const portal = "http://localhost:3000";
const start = performance.now();
try {
  for (const [origin, model] of [
    ["http://127.0.0.1:11434", chat],
    [embed, "bge-m3:latest"],
  ]) {
    const res = await fetch(origin + "/api/tags", { redirect: "error", signal: AbortSignal.timeout(5000) });
    assert((await res.json()).models.some((m) => m.name === model));
  }
  const {
    rows: [stats],
  } = await pool.query(`SELECT count(*) as indexed, count(distinct course_id) AS unique_courses,
    min(vector_dims(embedding)) AS dimensions, count(*) filter(where e.content_hash=${offerDocumentHash}) AS fresh
    FROM catalog_offer_embeddings e JOIN courses c ON c.id=e.course_id`);
  console.log(stats);
  assert.equal(stats.indexed, stats.unique_courses);
  assert.equal(stats.fresh, stats.indexed);
  assert.equal(stats.dimensions, 1024);
  let usedVector = false;
  const observed = {
    query: async (sql, params) => {
      const result = await pool.query(sql, params);
      if (sql.includes("<=>")) usedVector = true;
      return result;
    },
  };
  const visible = await fetch(catalog + "/api/v1/public-offers", { redirect: "error" });
  const courses = new Map((await visible.json()).data.map(o => [o.courseCode, o.learning?.skills ?? []]));
  let skills = 0;
  for (const [code, labels] of courses) {
    if (!code.startsWith("OER-")) continue;
    for (const label of labels) {
      const ranked = await searchPublicOffers(pool, { query: label, branchId, candidates:48 });
      assert(ranked.slice(0,3).some(o => o.courseCode === code), "Missing skill match " + label);
      skills++;
    }
  }
  assert(skills > 0);
  console.log({ skills });
  const query = { query: "Data Analyst", branchId };
  const plain = await searchPublicOffers(pool, query);
  // The first request may load BGE-M3 into memory after inactivity.
  const warm = await fetch(embed + "/api/embed", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "bge-m3:latest", input: ["SQL"], options: { num_thread: 4 } }),
    signal: AbortSignal.timeout(60000),
  });
  assert.equal((await warm.json()).embeddings[0].length, 1024);
  const begin = performance.now();
  const hybrid = await searchPublicOffers(observed, query, embed);
  console.log({
    usedVector,
    ms: Math.round(performance.now() - begin),
    plain: plain.map((o) => o.courseCode),
    hybrid: hybrid.map((o) => o.courseCode),
  });
  assert(usedVector && hybrid.some((o) => o.courseCode === "OER-DATA-CS50SQL"));
  const t = performance.now();
  const hint = await interpret(
    chat,
    "Em đang cân nhắc học lập trình Python để xây dự án cá nhân",
    AbortSignal.timeout(22000),
  );
  console.log({ hint, ms: Math.round(performance.now() - t) });
  assert.match(hint?.topic ?? "", /python/i);
  assert.equal(hint?.intent, "search");
  const turns = [
    "Em là sinh viên năm 2, chưa biết lập trình, muốn làm AI Engineer, mỗi ngày có thể học 2 tiếng và ngân sách khoảng 3 triệu.",
    "Mình biết Python rồi, giờ chỉ học được 5 giờ mỗi tuần.",
    "Gợi ý bài tập tự luyện",
  ];
  const context = [];
  for (const text of turns) {
    context.push({ text });
    const t = performance.now();
    const reply = await advise(context, branchId, catalog, portal, AbortSignal.timeout(30000), undefined, false, chat);
    console.log({ ms: Math.round(performance.now() - t), text: reply?.text });
    assert.match(reply.text, /AI Engineer/);
    assert.match(reply.text, context.length === 3 ? /Tự luyện gợi ý cho/ : /Tự luyện gợi ý:/);
    assert.match(reply.text, /3\.000\.000 ₫/);
    assert.match(reply.text, context.length === 1 ? /14 giờ\/tuần/ : /5 giờ\/tuần/);
    assert.equal(
      reply.sources[0].offers.some((o) => o.code === "OER-CODE-CS50P"),
      context.length === 1,
    );
  }
  const staff = await advise(
    [{ text: "Gặp tư vấn viên" }],
    randomUUID(),
    catalog,
    portal,
    AbortSignal.timeout(1000),
    undefined,
    false,
    chat,
  );
  assert.equal(staff.errorCode, "HANDOFF");
  console.log("PASS", Math.round(performance.now() - start), "ms");
} finally {
  await pool.end();
}
