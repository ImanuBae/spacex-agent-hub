import { cases as regression } from "./advisor-cases.mjs";
import { cases as holdout } from "./advisor-holdout.mjs";
import { followups } from "./advisor-followups.mjs";
import { advise } from "../services/conversation/dist/local-advisor.js";
import { profile } from "../services/conversation/dist/learner.js";
import { writeFile, readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { isDeepStrictEqual } from "node:util";
const cases =
  process.env.ADVISOR_HOLDOUT === "followups" ? followups : process.env.ADVISOR_HOLDOUT === "1" ? holdout : regression;
const allCases = [...regression, ...holdout, ...followups].map((c) => JSON.stringify([...c.initial, ...c.messages]));
if (new Set(allCases).size !== allCases.length) throw Error("Duplicate case");

const dir = process.argv[2],
  url = process.env.ADVISOR_LOCAL_CATALOG === "1" ? "http://127.0.0.1:4001" : "http://127.0.0.1:45836",
  branch = process.env.ADVISOR_LOCAL_CATALOG === "1" ? process.env.CHAT_BRANCH_ID : crypto.randomUUID();
const catalog = (await (await fetch(url + "/api/v1/public-offers")).json()).data;
const offers = new Map(catalog.map((o) => [o.packageId, o]));
let before;
if (process.argv[3]) {
  const src = stripTypeScriptTypes(await readFile(process.argv[3], "utf8")).replace(
    /from "([^"]+)"/g,
    (_, id) => 'from "' + import.meta.resolve(id) + '"',
  );
  if (process.argv[4]) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, allowExitOnIdle: true });
    const old = stripTypeScriptTypes(await readFile(process.argv[4], "utf8")).replaceAll(
      'from "./',
      'from "' + new URL("../services/catalog/dist/", import.meta.url),
    );
    const { searchPublicOffers } = await import("data:text/javascript;base64," + Buffer.from(old).toString("base64"));
    globalThis.fetch = async (_, init) =>
      Response.json({ data: await searchPublicOffers(pool, JSON.parse(init.body)) });
  }
  before = (await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"))).catalogCourseReply;
}
const rows = [];
await writeFile(dir + "/cases.json", JSON.stringify(cases, null, 2));
for (const c of cases) {
  let previous, reply;
  const turns = [],
    times = [];
  for (const text of [...c.initial, ...c.messages]) {
    turns.push({ text, previous });
    const start = performance.now();
    reply = before
      ? await before(text, branch, url, "", AbortSignal.timeout(5000))
      : await advise(turns, branch, url, "", AbortSignal.timeout(5000));
    times.push(performance.now() - start);
    previous = reply?.sources?.[0]?.offers ?? previous;
  }
  const p = profile(turns),
    text = reply?.text ?? "",
    refs = reply?.sources?.[0]?.offers ?? [];
  const codes = refs.slice(0, 3).map((o) => offers.get(o.packageId)?.courseCode);
  const intent =
    reply?.errorCode === "HANDOFF" ? "handoff" : /^Mình (chỉ hỗ trợ|không thể đảm bảo)/.test(text) ? "scope" : p.intent;
  const errors = [];
  if (!before && c.intent !== intent) errors.push("intent");
  if (
    !before &&
    Object.entries(c.extract).some(([key, v]) => !isDeepStrictEqual(v, p[key] instanceof Set ? [...p[key]] : p[key]))
  )
    errors.push("extract");
  if (!c.codes.every((code) => codes.includes(code))) errors.push("top3");
  if (
    !{
      offer: refs.length,
      steps: refs.some((r) => r.step),
      clarify: !refs.length && text.includes("?"),
      scope: intent === "scope",
      handoff: intent === "handoff",
    }[c.behavior]
  )
    errors.push("behavior");
  if (c.forbidden.some((s) => text.toLowerCase().includes(s.toLowerCase()))) errors.push("forbidden");
  if (
    refs.some((ref) => {
      const o = offers.get(ref.packageId);
      return (
        !o ||
        (o.sellable && !text.includes(o.priceVnd.toLocaleString("vi-VN") + " ₫")) ||
        (o.priceVnd > c.extract.budget && o.sellable)
      );
    })
  )
    errors.push("truth");
  rows.push({ id: c.id, group: c.group, errors, times, intent, goal: p.goal, codes, text });
}
const metric = (filter, flag) => {
  const a = rows.filter((r, i) => filter(cases[i]));
  return [a.filter((r) => (flag ? !r.errors.includes(flag) : !r.errors.length)).length, a.length];
};
const times = rows.flatMap((r) => r.times).sort((a, b) => a - b);
const summary = {
  pass: metric(() => true),
  intent: before ? null : metric(() => true, "intent"),
  extract: before ? null : metric((c) => Object.keys(c.extract).length, "extract"),
  top3: metric((c) => c.codes.length, "top3"),
  multi: metric((c) => c.group === "multi"),
  truth: metric(() => true, "truth"),
  turns: times.length,
  p50: times[Math.floor(times.length * 0.5)],
  p95: times[Math.floor(times.length * 0.95)],
};
console.log(summary);
await writeFile(dir + (before ? "/baseline.json" : "/results.json"), JSON.stringify({ summary, rows }, null, 2));
if (!before)
  for (const r of rows.filter((r) => r.errors.length))
    console.log(r.id, r.errors.join(","), r.goal, r.intent, r.codes.join(","));
if (!before && rows.some((r) => r.errors.length)) process.exitCode = 1;
