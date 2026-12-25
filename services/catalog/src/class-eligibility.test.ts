import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compileSyntheticScalarTreeArtifact } from "@spacex/ml-runtime";
import { createClassApp } from "../../class-schedule/src/app.js";
import { createApp } from "./app.js";
import { createClassEligibilityLookup, verifyClassEligibility } from "./class-eligibility.js";
import type { OfferRanker } from "./offer-ranker.js";
import { registerCatalogRoutes } from "./routes.js";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("./db/client.js", () => ({ db: {}, pool: { query } }));

const uuid = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const branchId = uuid(1);
const otherBranch = uuid(2);
const baseTime = Math.floor(Date.now() / 1000) * 1000;
const isoAt = (offsetMs: number) => new Date(baseTime + offsetMs).toISOString();
const nowIso = isoAt(0);
const cutoffIso = isoAt(24 * 3_600_000);
const decisionIso = isoAt(47 * 3_600_000);
const s1Start = isoAt(48 * 3_600_000);
const s1End = isoAt(50 * 3_600_000);
const s2Start = isoAt(72 * 3_600_000);
const s2End = isoAt(74 * 3_600_000);

const offers = [
  {
    packageId: uuid(11), courseId: uuid(21), courseCode: "PY-EXACT",
    courseName: "Python", packageName: "Python Standard",
    priceVnd: 350_000, sessionCount: 2, sellable: true,
    deliveryModes: ["online"], reason: "Exact title",
  },
  {
    packageId: uuid(12), courseId: uuid(22), courseCode: "PY-MID",
    courseName: "Data with Python A", packageName: "Standard",
    priceVnd: 650_000, sessionCount: 2, sellable: true,
    deliveryModes: ["online"], reason: "Tail A",
  },
  {
    packageId: uuid(13), courseId: uuid(23), courseCode: "PY-HIGH",
    courseName: "Data with Python B", packageName: "Self study",
    priceVnd: 900_000, sessionCount: 2, sellable: true,
    deliveryModes: ["online"], reason: "Tail B",
  },
];

const dbRows = (overrides: Array<Record<string, unknown>> = []) =>
  offers.map((o, i) => ({
    ...o,
    priceVnd: String(o.priceVnd),
    exact_title: i === 0,
    exact_label: false,
    exact_meta: false,
    exact_field: false,
    exact_title_length: i === 0 ? 6 : 0,
    keyword_score: "18",
    title_hits: "1",
    branch_ids: [branchId],
    self_study: false,
    ...(overrides[i] ?? {}),
  }));

const rankFeatures = [
  "exact_title", "lexical_score", "title_hits", "price_vnd", "has_budget",
  "price_fraction", "available", "full", "direct_branch", "single_mode",
];
const compiledLambdaRank = compileSyntheticScalarTreeArtifact({
  dataset: "synthetic",
  feature_schema: rankFeatures,
  model: {
    objective: "lambdarank",
    num_class: 1,
    num_tree_per_iteration: 1,
    average_output: false,
    feature_names: rankFeatures.map((_, i) => `Column_${i}`),
    max_feature_idx: rankFeatures.length - 1,
    tree_info: [{
      tree_index: 0,
      num_cat: 0,
      tree_structure: {
        split_feature: 3, // price_vnd: promote higher-priced tail row above lower-priced tail row
        threshold: 700_000,
        decision_type: "<=",
        missing_type: "None",
        left_child: { leaf_value: 0.2 },
        right_child: { leaf_value: 0.9 },
      },
    }],
  },
}, "lambdarank");

type MockClassRow = {
  id: string; code: string; name: string; course_id: string; package_id: string; branch_id: string;
  teacher_id: string | null; teacher_account_id: string | null; mode: "online" | "onsite";
  self_paced: boolean; session_count: number; room_id: string | null; online_url: string | null;
  capacity: number; minimum_size: number; minimum_policy_version: string | null;
  registration_closes_at: Date; decision_at: Date;
  status: "DRAFT" | "PLANNED" | "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  version: number;
};
type MockSessionRow = { class_id: string; starts_at: Date; ends_at: Date; active: boolean };
type MockHoldRow = { class_id: string; status: "HELD" | "COMMITTED" | "CANCELLED" | "EXPIRED"; expires_at: Date };

const makeClass = (id: number, offerIdx: number, overrides: Partial<MockClassRow> = {}): MockClassRow => ({
  id: uuid(100 + id),
  code: `CLS-${id}`,
  name: `Class ${id}`,
  course_id: offers[offerIdx].courseId,
  package_id: offers[offerIdx].packageId,
  branch_id: branchId,
  teacher_id: uuid(900),
  teacher_account_id: uuid(901),
  mode: "online",
  self_paced: false,
  session_count: 2,
  room_id: null,
  online_url: "https://room.example.test/live",
  capacity: 5,
  minimum_size: 0,
  minimum_policy_version: null,
  registration_closes_at: new Date(cutoffIso),
  decision_at: new Date(decisionIso),
  status: "OPEN",
  version: 1,
  ...overrides,
});

const makeTwoSessions = (classIdNum: number): MockSessionRow[] => [
  { class_id: uuid(100 + classIdNum), starts_at: new Date(s1Start), ends_at: new Date(s1End), active: true },
  { class_id: uuid(100 + classIdNum), starts_at: new Date(s2Start), ends_at: new Date(s2End), active: true },
];

const auth = {
  secret: "catalog-class-eligibility-test-secret-32-bytes",
  issuer: "test",
  audience: "test",
  identityUrl: "http://127.0.0.1:1",
};
const catalogAuth = { ...auth, secret: "catalog-only-test-secret-at-least-32-bytes-long" };
const classEligibilitySecret = "fixture-only-class-catalog-shared-secret-32";
const classConfig = { classEligibilitySecret, orgUrl:"http://127.0.0.1:1", catalogUrl:"http://127.0.0.1:1", demo:false,ttlSeconds:1200 };

const servers: Server[] = [];
async function listen(server: Server) {
  servers.push(server);
  if (!server.listening) server.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    if (server.listening && server.address()) { resolve(); return; }
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function createClassPool(now: Date, classes: MockClassRow[], sessions: MockSessionRow[], holds: MockHoldRow[] = []) {
  const sqlLog: string[] = [];
  const client = {
    async query(sql: string, params: unknown[] = []) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      sqlLog.push(normalized);
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SET TRANSACTION)/i.test(normalized)) return { rows: [], rowCount: 0 };
      if (normalized.includes("FROM holds WHERE class_id=$1")) {
        const scoped = holds.filter(h => h.class_id === params[0]);
        return {
          rows: [{
            now,
            committed: scoped.filter(h => h.status === "COMMITTED").length,
            held: scoped.filter(h => h.status === "HELD" && h.expires_at > now).length,
          }],
          rowCount: 1,
        };
      }
      if (normalized.includes("SELECT transaction_timestamp() AS now")) return { rows: [{ now }], rowCount: 1 };
      if (normalized.includes("FROM classes c JOIN jsonb_to_recordset")) {
        const reqOffers = JSON.parse(String(params[0])) as { courseId: string; packageId: string }[];
        const targetBranch = params[1] as string;
        const mode = params[2] as string | null;
        const rows = classes.filter(r =>
          r.branch_id === targetBranch &&
          (!mode || r.mode === mode) &&
          reqOffers.some(o => o.courseId === r.course_id && o.packageId === r.package_id));
        return { rows, rowCount: rows.length };
      }
      if (normalized.includes("FROM sessions WHERE class_id=$1")) {
        const rows = sessions
          .filter(s => s.class_id === params[0] && s.active)
          .sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime())
          .map(s => ({ starts_at: s.starts_at, ends_at: s.ends_at }));
        return { rows, rowCount: rows.length };
      }
      throw new Error(`Unexpected SQL: ${normalized}`);
    },
    release() {},
  };
  return { sqlLog, pool: { async connect() { return client; } } as unknown as Pool };
}

async function startClassServer(classes: MockClassRow[], sessions: MockSessionRow[], holds: MockHoldRow[] = [], now = new Date(nowIso)) {
  const paths: string[] = [];
  const { pool, sqlLog } = createClassPool(now, classes, sessions, holds);
  const app = createClassApp(pool, auth, classConfig);
  const wrapper = createServer((req, res) => {
    paths.push(`${req.method} ${req.url}`);
    app(req, res);
  });
  return { url: await listen(wrapper), paths, sqlLog };
}

async function callCatalog(
  body: Record<string, unknown>,
  ranker?: OfferRanker,
  classUrl?: string,
) {
  const app = createApp("catalog-test", a => registerCatalogRoutes(a, catalogAuth, undefined, undefined, ranker, classUrl, classEligibilitySecret));
  const url = await listen(app.listen(0, "127.0.0.1"));
  const response = await fetch(`${url}/internal/catalog/offer-search`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
  return (await response.json()).data;
}

const makeRawResponse = (overrides: Record<string, unknown> = {}) => ({
  data: {
    branchId,
    mode: "online",
    serverTime: nowIso,
    offers: offers.map(o => ({
      courseId: o.courseId,
      packageId: o.packageId,
      branchId,
      registerable: true,
      classes: [{
        classId: uuid(500 + offers.indexOf(o)),
        courseId: o.courseId,
        packageId: o.packageId,
        branchId,
        mode: "online",
        status: "OPEN",
        version: 1,
        selfPaced: false,
        sessionCount: 2,
        sessions: [
          { startsAt: s1Start, endsAt: s1End },
          { startsAt: s2Start, endsAt: s2End },
        ],
        capacity: 5,
        availableSeats: 2,
        registrationClosesAt: cutoffIso,
        ready: true,
        registerable: true,
      }],
    })),
    ...overrides,
  },
});

async function startRawClassServer(handler: (reqUrl: string, body: string) => { status?: number; body?: unknown; raw?: string; delayMs?: number; redirect?: string }) {
  const hits: string[] = [];
  const server = createServer(async (req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const result = handler(req.url ?? "", Buffer.concat(chunks).toString("utf8"));
    if (result.delayMs) await new Promise(r => setTimeout(r, result.delayMs));
    if (result.redirect) {
      res.writeHead(302, { location: result.redirect });
      res.end();
      return;
    }
    res.writeHead(result.status ?? 200, { "content-type": "application/json" });
    // Test owner echoes each actual nonce unless a specific adversarial nonce was provided.
    const body=result.body as {data?:Record<string,unknown>}|undefined;
    const request=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(body?.data&&!Object.hasOwn(body.data,"requestId"))body.data.requestId=request.requestId;
    res.end(result.raw ?? JSON.stringify(body));
  });
  return { url: await listen(server), hits };
}

beforeEach(() => {
  vi.spyOn(performance, "now").mockReturnValue(0);
  query.mockReset();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  while (servers.length) {
    const server = servers.pop()!;
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

describe("M4 Catalog -> Class real registration-eligibility verification", () => {
  const requestBody = { branchId, query: "python", candidates: 48, mode: "online" };

  it("verifies real Class eligibility end-to-end, reranks only tail with LambdaRank, supports self-paced and expired holds, and never writes or self-enrolls", async () => {
    const cls = await startClassServer(
      [
        makeClass(1, 0, { capacity: 2 }),
        makeClass(2, 1, { status: "CANCELLED" }), // older closed class must not block current open class
        makeClass(3, 1, { capacity: 2 }),
        makeClass(4, 2, { self_paced: true, teacher_id: null, teacher_account_id: null }),
      ],
      [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      [
        { class_id: uuid(101), status: "COMMITTED", expires_at: new Date(cutoffIso) },
        { class_id: uuid(101), status: "HELD", expires_at: new Date(baseTime - 60_000) }, // expired hold does not consume seat
      ],
    );
    query.mockResolvedValue({ rows: dbRows([{}, {}, { self_study: true }]) });
    const score = vi.fn((f: readonly number[]) => compiledLambdaRank(f));
    const ranker: OfferRanker = { dataset: "synthetic", mode: "on", score };

    const result = await callCatalog(requestBody, ranker, cls.url);
    expect(result.map((o: { packageId: string }) => o.packageId)).toEqual([offers[0].packageId, offers[2].packageId, offers[1].packageId]);
    expect(cls.paths).toEqual(["POST /internal/classes/registration-eligibility"]);
    expect(cls.sqlLog).toContain("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    expect(cls.sqlLog.some(sql => /^(INSERT|UPDATE|DELETE)\b/i.test(sql))).toBe(false);
    expect(score).toHaveBeenCalledTimes(2);
    for (const [features] of score.mock.calls) {
      expect(features).toHaveLength(10);
      expect((features as number[]).every(n => typeof n === "number" && Number.isFinite(n))).toBe(true);
    }
  });

  it("falls back atomically without calling score when any class is sold out, closed, unready, wrong course/branch, or wrong schedule", async () => {
    const scenarios: Array<{ name: string; classes: MockClassRow[]; sessions: MockSessionRow[]; holds?: MockHoldRow[]; rowOverrides?: Array<Record<string, unknown>> }> = [
      {
        name: "sold out (committed + active hold >= capacity)",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { capacity: 2 })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
        holds: [
          { class_id: uuid(103), status: "COMMITTED", expires_at: new Date(cutoffIso) },
          { class_id: uuid(103), status: "HELD", expires_at: new Date(baseTime + 15 * 60_000) },
        ],
      },
      ...(["DRAFT", "PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const).map(status => ({
        name: `closed status ${status}`,
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { status })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      })),
      {
        name: "registration cutoff passed",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { registration_closes_at: new Date(nowIso) })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      },
      {
        name: "missing condition (no teacher assigned)",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { teacher_id: null })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      },
      {
        name: "wrong courseId",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { course_id: uuid(999) })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      },
      {
        name: "wrong branchId",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { branch_id: otherBranch })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      },
      {
        name: "wrong sessionCount relative to Catalog package",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { session_count: 3 })],
        sessions: [
          ...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3),
          { class_id: uuid(103), starts_at: new Date(baseTime + 96 * 3_600_000), ends_at: new Date(baseTime + 98 * 3_600_000), active: true },
        ],
      },
      {
        name: "session starts before registration cutoff",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { registration_closes_at: new Date(s1Start) })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
      },
      {
        name: "self_study mismatch (selfPaced class for non-self-study package)",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { self_paced: true, teacher_id: null, teacher_account_id: null })],
        sessions: [...makeTwoSessions(1), ...makeTwoSessions(2)],
      },
      {
        name: "split-brain (one class has seats + wrong sessionCount, another has right schedule + 0 seats)",
        classes: [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2, { session_count: 1, capacity: 5 }), makeClass(4, 2, { session_count: 2, capacity: 1 })],
        sessions: [
          ...makeTwoSessions(1), ...makeTwoSessions(2),
          { class_id: uuid(103), starts_at: new Date(s1Start), ends_at: new Date(s1End), active: true },
          ...makeTwoSessions(4),
        ],
        holds: [{ class_id: uuid(104), status: "COMMITTED", expires_at: new Date(cutoffIso) }],
      },
    ];

    for (const scenario of scenarios) {
      const cls = await startClassServer(scenario.classes, scenario.sessions, scenario.holds ?? []);
      query.mockResolvedValue({ rows: dbRows(scenario.rowOverrides) });
      const score = vi.fn((f: readonly number[]) => compiledLambdaRank(f));
      const result = await callCatalog(requestBody, { dataset: "synthetic", mode: "on", score }, cls.url);
      expect(result, scenario.name).toEqual(offers);
      expect(score, scenario.name).not.toHaveBeenCalled();
    }
  });

  it("rejects stale, skewed, conflicting, tampered, and expired raw Class responses", async () => {
    const mutateOffer = (fn: (offer: Record<string, unknown>, cls: Record<string, unknown>) => void) => {
      const payload = makeRawResponse();
      const offer = payload.data.offers[2] as unknown as Record<string, unknown>;
      const cls = (offer.classes as Array<Record<string, unknown>>)[0];
      fn(offer, cls);
      return payload;
    };

    const cases: Array<{ name: string; status?: number; body?: unknown; raw?: string; redirect?: string; delayMs?: number; nowMs?: number }> = [
      { name: "stale serverTime (>10s old)", body: makeRawResponse({ serverTime: isoAt(-11_000) }) },
      { name: "future-skewed serverTime (>5s ahead)", body: makeRawResponse({ serverTime: isoAt(6_000) }) },
      { name:"stale/replayed request nonce", body:makeRawResponse({requestId:uuid(777)}) },
      { name:"reordered slate",body:makeRawResponse({offers:[...makeRawResponse().data.offers].reverse()}) },
      { name:"foreign root branchId",body:makeRawResponse({branchId:otherBranch}) },
      { name: "wrong root mode", body: makeRawResponse({ mode: "onsite" }) },
      { name: "missing offer entry", body: makeRawResponse({ offers: makeRawResponse().data.offers.slice(0, 2) }) },
      { name: "duplicate packageId entry", body: makeRawResponse({ offers: [makeRawResponse().data.offers[0], makeRawResponse().data.offers[0], makeRawResponse().data.offers[2]] }) },
      { name: "foreign class courseId", body: mutateOffer((_o, c) => { c.courseId = uuid(999); }) },
      { name: "foreign class branchId", body: mutateOffer((_o, c) => { c.branchId = otherBranch; }) },
      { name: "duplicate classId", body: mutateOffer((o, c) => { o.classes = [c, c]; }) },
      { name: "registerable=true conflicts with availableSeats=0", body: mutateOffer((_o, c) => { c.availableSeats = 0; c.registerable = true; }) },
      { name: "registerable=true conflicts with status=PLANNED", body: mutateOffer((_o, c) => { c.status = "PLANNED"; c.registerable = true; }) },
      { name: "registerable=true conflicts with ready=false", body: mutateOffer((_o, c) => { c.ready = false; c.registerable = true; }) },
      { name: "registerable=false conflicts with valid open class", body: mutateOffer((o, c) => { c.registerable = false; o.registerable = false; }) },
      { name: "offer.registerable conflicts with offer.classes", body: mutateOffer((o) => { o.registerable = false; }) },
      { name: "availableSeats > capacity", body: mutateOffer((_o, c) => { c.availableSeats = 6; }) },
      { name: "overlapping sessions", body: mutateOffer((_o, c) => { c.sessions = [{ startsAt: s1Start, endsAt: isoAt(73 * 3_600_000) }, { startsAt: s2Start, endsAt: s2End }]; }) },
      { name: "HTTP 500", status: 500, body: { error: { code: "INTERNAL_ERROR" } } },
      { name: "HTTP 503", status: 503, body: { error: { code: "UNAVAILABLE" } } },
      { name: "HTTP 400", status: 400, body: { error: { code: "VALIDATION_ERROR" } } },
      { name: "HTTP 403", status: 403, body: { error: { code: "FORBIDDEN" } } },
      { name: "HTTP 404", status: 404, body: { error: { code: "NOT_FOUND" } } },
      { name: "HTTP 302 redirect rejected", redirect: "http://127.0.0.1:1/other" },
      { name: "malformed JSON", raw: "{" },
      { name: "extra unknown field", body: { ...makeRawResponse(), extra: true } },
    ];

    for (const c of cases) {
      const server = await startRawClassServer(() => c);
      const result = await verifyClassEligibility(
        server.url,
        requestBody,
        offers,
        dbRows(),
        { secret:classEligibilitySecret, now: () => c.nowMs ?? baseTime, maxAgeMs: 10_000, maxFutureSkewMs: 5_000, timeoutMs: 500 },
      );
      expect(result, c.name).toBeUndefined();
    }

    // Cutoff valid at serverTime but expired at Catalog now -> marks offer ineligible and triggers fallback
    const expiredAtCatalog = await startRawClassServer(() => ({
      body: mutateOffer((_o, c) => { c.registrationClosesAt = isoAt(4_000); }),
    }));
    const expiredFacts = await verifyClassEligibility(
      expiredAtCatalog.url,
      requestBody,
      offers,
      dbRows(),
      { secret:classEligibilitySecret, now: () => baseTime + 5_000, maxAgeMs: 10_000, maxFutureSkewMs: 5_000, timeoutMs: 500 },
    );
    expect(expiredFacts?.get(offers[2].packageId)).toMatchObject({
      courseId: offers[2].courseId,
      packageId: offers[2].packageId,
      branchId,
      available: false,
      scheduleFits: false,
      funnelReady: false,
    });

    // Timeout and invalid/missing classUrl
    const slow = await startRawClassServer(() => ({ body: makeRawResponse(), delayMs: 250 }));
    expect(await verifyClassEligibility(slow.url, requestBody, offers, dbRows(), { secret:classEligibilitySecret, timeoutMs: 50, now: () => baseTime })).toBeUndefined();
    for (const badUrl of [undefined, "", "ftp://127.0.0.1:4004", "http://user:pass@127.0.0.1:4004", "http://127.0.0.1:4004/sub", "http://127.0.0.1:4004?x=1", "http://127.0.0.1:1"]) {
      expect(await verifyClassEligibility(badUrl, requestBody, offers, dbRows(), { secret:classEligibilitySecret, timeoutMs: 100, now: () => baseTime }), String(badUrl)).toBeUndefined();
    }
  });

  it("denies absent service credentials, missing self-study evidence, and lookup errors or expiry across scoring", async () => {
    const child=await startRawClassServer(()=>({body:makeRawResponse()}));
    expect(await verifyClassEligibility(child.url,requestBody,offers,dbRows())).toBeUndefined();
    const missing=dbRows().map(row=>({...row,self_study:undefined}));
    expect(await verifyClassEligibility(child.url,requestBody,offers,missing,{secret:classEligibilitySecret})).toBeUndefined();
    expect(child.hits).toEqual([]);
    query.mockResolvedValue({rows:dbRows()});
    const score=vi.fn((f:readonly number[])=>compiledLambdaRank(f));
    expect(await callCatalog(requestBody,{dataset:"synthetic",mode:"on",score,verifyClassEligibility:async()=>{throw Error("fixture owner unavailable");}})).toEqual(offers);
    expect(score).not.toHaveBeenCalled();
    const now=Date.now(), clock=vi.spyOn(Date,"now").mockReturnValue(now);
    const facts=new Map(offers.map(o=>[o.packageId,{courseId:o.courseId,packageId:o.packageId,branchId,available:true,scheduleFits:true,funnelReady:true,verifiedAtMs:now,validUntilMs:now+5}]));
    const expire=vi.fn((f:readonly number[])=>{clock.mockReturnValue(now+5);return compiledLambdaRank(f);});
    expect(await callCatalog(requestBody,{dataset:"synthetic",mode:"on",score:expire,verifyClassEligibility:async()=>facts})).toEqual(offers);
    expect(expire).toHaveBeenCalled();
    clock.mockRestore();
  });

  it("skips Class API and model in production or when hard filters fail, preserves shadow fallback, and fails closed without any eligibility source", async () => {
    const cls = await startClassServer(
      [makeClass(1, 0), makeClass(2, 1), makeClass(3, 2)],
      [...makeTwoSessions(1), ...makeTwoSessions(2), ...makeTwoSessions(3)],
    );
    const score = vi.fn((f: readonly number[]) => compiledLambdaRank(f));

    // Hard filters fail before calling Class API
    for (const [override, body] of [
      [{ sellable: false }, requestBody],
      [{ deliveryModes: ["onsite"] }, requestBody],
      [{ branch_ids: [otherBranch] }, requestBody],
      [{ learning: { prerequisites: ["PY-00"] } }, requestBody],
      [{ learning: { requires: ["SQL"] } }, requestBody],
      [{}, { ...requestBody, budget: { ceiling: 900_000, exclusive: true } }],
      [{}, { ...requestBody, codes: ["PY-EXACT"] }],
    ] as const) {
      query.mockResolvedValue({ rows: dbRows([{}, {}, override]) });
      const res = await callCatalog(body, { dataset: "synthetic", mode: "on", score }, cls.url);
      expect(res.map((o: { packageId: string }) => o.packageId)).toEqual(offers.map(o => o.packageId));
      expect(cls.paths).toEqual([]);
      expect(score).not.toHaveBeenCalled();
    }

    // No classUrl and no eligibility callback fails closed
    query.mockResolvedValue({ rows: dbRows() });
    expect(await callCatalog(requestBody, { dataset: "synthetic", mode: "on", score })).toEqual(offers);
    expect(score).not.toHaveBeenCalled();

    // Shadow mode verifies Class, runs model, still returns exact SQL fallback
    expect(await callCatalog(requestBody, {
      dataset: "synthetic",
      mode: "shadow",
      verifyClassEligibility: createClassEligibilityLookup(cls.url, { secret:classEligibilitySecret }),
      score,
    })).toEqual(offers);
    expect(cls.paths).toEqual(["POST /internal/classes/registration-eligibility"]);
    expect(score).toHaveBeenCalledTimes(2);

    // Production mode never calls Class API or model and uses unmodified SQL rows
    cls.paths.length = 0;
    score.mockClear();
    vi.stubEnv("NODE_ENV", "production");
    query.mockResolvedValue({ rows: offers.map(o => ({ ...o, priceVnd: String(o.priceVnd) })) });
    expect(await callCatalog(requestBody, { dataset: "synthetic", mode: "on", score }, cls.url)).toEqual(offers);
    expect(cls.paths).toEqual([]);
    expect(score).not.toHaveBeenCalled();
  });
});
