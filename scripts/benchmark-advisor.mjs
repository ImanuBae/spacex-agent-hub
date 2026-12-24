// Run against the local stack only. Include real inference, exclude the browser and queue.
import { advise } from "../services/conversation/dist/local-advisor.js";
import assert from "node:assert/strict";
const model = "qwen3:1.7b";
const catalog = "http://127.0.0.1:4001";
const ollama = "http://127.0.0.1:11434";
const slowMs = 1000;
const branch = process.env.CHAT_BRANCH_ID;
assert(branch);
function span(intervals) {
  if (!intervals.length) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0,
    [start, end] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= end) end = Math.max(end, e);
    else {
      total += end - start;
      start = s;
      end = e;
    }
  }
  return total + (end - start);
}
assert.equal(
  span([
    [20, 55],
    [10, 30],
    [25, 40],
    [60, 70],
  ]),
  55,
);
const send = globalThis.fetch;
let calls = 0;
let active = null;
globalThis.fetch = async (url, options) => {
  const target = new URL(url instanceof Request ? url.url : url);
  assert([catalog, ollama].includes(target.origin));
  if (target.origin === ollama && target.pathname === "/api/chat") calls++;
  const bucket = active ? (target.origin === catalog ? active.catalog : active.model) : null;
  const start = performance.now();
  try {
    return await send(url, { ...options, redirect: "error" });
  } finally {
    if (bucket) bucket.push([start, performance.now()]);
  }
};
const rows = [];
const turns = [
  "Học SQL",
  "Cho mình lộ trình AI Engineer",
  "Lộ trình Data Analyst",
  "Lộ trình Web Developer, mình biết Python rồi",
];
for (let round = 0; round < 4; round++) {
  for (const text of turns) {
    const start = performance.now(),
      previous = calls,
      spans = { catalog: [], model: [] };
    active = spans;
    let r;
    try {
      r = await advise([{ text }], branch, catalog, "", AbortSignal.timeout(27000), undefined, false, model);
    } finally {
      active = null;
    }
    const total = performance.now() - start;
    const ms = Math.round(total);
    const catalogMs = Math.round(span(spans.catalog));
    const modelMs = Math.round(span(spans.model));
    const otherMs = Math.max(0, Math.round(total - span([...spans.catalog, ...spans.model])));
    const codes = r?.sources?.[0]?.offers?.map((o) => o.code);
    assert(codes?.length, text);
    if (text.includes("lộ trình") || text.includes("Lộ trình")) assert(r.sources[0].offers[0].step === 1);
    const row = { round, text, ms, catalogMs, modelMs, otherMs, slow: ms >= slowMs, calls: calls - previous, codes };
    console.log(JSON.stringify(row));
    if (round) rows.push(row);
  }
}
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
console.log(
  JSON.stringify({
    n: rows.length,
    calls: rows.reduce((n, r) => n + r.calls, 0),
    p50: ms[5],
    p95: ms[11],
    slow: rows.filter((r) => r.slow).length,
    slowCatalog: rows.filter((r) => r.catalogMs >= slowMs).length,
    slowModel: rows.filter((r) => r.modelMs >= slowMs).length,
    slowOther: rows.filter((r) => r.otherMs >= slowMs).length,
  }),
);
