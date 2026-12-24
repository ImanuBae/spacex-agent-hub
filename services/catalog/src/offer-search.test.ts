import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { searchPublicOffers } from "./offer-search.js";
import { indexOfferBatch, offerDocumentHash } from "./offer-embeddings.js";

afterEach(() => vi.unstubAllGlobals());
it("keeps keyword retrieval when the local embedding model is offline", async () => {
    const post = vi.fn().mockRejectedValue(Error("offline"));
    vi.stubGlobal("fetch", post);
    const query = vi.fn().mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [{ priceVnd: "700000" }] });
    const result = await searchPublicOffers({ query } as unknown as Pool, {
        query: "học SQL 0901234567", branchId: crypto.randomUUID(),
    }, "http://127.0.0.1:11434");
    expect(result).toEqual([{ priceVnd: 700000 }]);
    expect(JSON.parse(post.mock.calls[0][1].body).input).toEqual(["sql"]);
    expect(query.mock.calls[1][0]).not.toContain("<=>");
});

it("includes learning metadata in the document hash and skips unchanged batches", async () => {
    const post = vi.fn().mockResolvedValue(Response.json({ embeddings:[Array(1024).fill(0.1)] }));
    vi.stubGlobal("fetch", post);
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ id: crypto.randomUUID(), document:"AI", hash:"abc" }] })
        .mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [] });
    const run = () => indexOfferBatch({ query } as unknown as Pool,"http://127.0.0.1:11434",AbortSignal.timeout(500));
    expect(offerDocumentHash).toContain("c.learning");
    expect(await run()).toBe(1);
    expect(query.mock.calls[1][0]).toContain("ON CONFLICT(course_id)");
    expect(await run()).toBe(0);
    expect(post).toHaveBeenCalledTimes(1);
});

it("uses the current Catalog for exact advisor matches without invoking embeddings", async () => {
    const post = vi.fn();
    vi.stubGlobal("fetch", post);
    const query = vi.fn()
        .mockResolvedValueOnce({ rows: [{ courseName:"A", learning:{aliases:["Phân tích"]}, priceVnd:"120000" }] })
        .mockResolvedValueOnce({ rows: [{ courseName:"A", learning:{aliases:["Phân tích"]}, priceVnd:"150000" }] });
    const pool = { query } as unknown as Pool;
    const input = { query:"phan tich", branchId:crypto.randomUUID(), candidates:48 };
    expect((await searchPublicOffers(pool, input, "http://127.0.0.1:56474"))[0].priceVnd).toBe(120000);
    expect((await searchPublicOffers(pool, input, "http://127.0.0.1:56474"))[0].priceVnd).toBe(150000);
    expect(post).not.toHaveBeenCalled();
});

it("finishes one cold start in the background and serves keywords meanwhile", async () => {
    vi.useFakeTimers();
    try {
        let complete!: (value: Response) => void;
        const post = vi.fn()
            .mockImplementationOnce((_url, init) => new Promise((_resolve, reject) =>
                init.signal.addEventListener("abort", () => reject(init.signal.reason))))
            .mockImplementationOnce(() => new Promise<Response>(resolve => { complete = resolve; }));
        vi.stubGlobal("fetch", post);
        const query = vi.fn(async (sql:string) => sql.startsWith("SELECT 1") ? {rowCount:1} : {rows:[{priceVnd:"5"}]});
        const run = () => searchPublicOffers({ query } as unknown as Pool, {
            query:"tài chính", branchId:crypto.randomUUID(),
        }, "http://127.0.0.1:56474");
        const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
            const controller = new AbortController();
            setTimeout(() => controller.abort(), ms);
            return controller.signal;
        });
        const first = run();
        await vi.advanceTimersByTimeAsync(1200);
        expect(await first).toEqual([{priceVnd:5}]);
        expect(await run()).toEqual([{priceVnd:5}]);
        expect(post).toHaveBeenCalledTimes(2);
        expect(JSON.parse(post.mock.calls[1][1].body).input).toEqual(["SQL"]);
        complete(Response.json({embeddings:[Array(1024).fill(0)]}));
        await vi.advanceTimersByTimeAsync(0);
        timeout.mockRestore();
    } finally {
        vi.restoreAllMocks();
        vi.useRealTimers();
    }
});

it("only associates a guide with the track actually listed on the course", async () => {
    const { guidanceFor } = await import("./career-guides.js");
    expect(guidanceFor(null)).toEqual([]);
    expect(guidanceFor({tracks:[{name:"New program",order:1}]})).toEqual([]);
    expect(guidanceFor({tracks:[{name:"Data Science",order:2}]}).map(g=>g.name)).toEqual(["Data Science"]);
});

it("treats preferences as suggestions only for one clear interest", async () => {
    const { interestTrack } = await import("./career-guides.js");
    expect(interestTrack("xem số liệu và làm báo cáo")).toBe("Data Analyst");
    expect(interestTrack("không thích làm báo cáo")).toBeUndefined();
    expect(interestTrack("báo cáo và giao diện")).toBeUndefined();
});

it("applies the price ceiling to paid OER while allowing non-sellable references", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await searchPublicOffers({ query } as unknown as Pool, {
        query: "SQL", branchId: crypto.randomUUID(), candidates: 5, budget: { ceiling: 500000, exclusive: true },
    });
    const [statement, args] = query.mock.calls[0];
    expect(statement).toContain(`"courseCode" LIKE 'OER-%' AND NOT sellable`);
    expect(statement).toContain(`sellable AND CASE WHEN $3 THEN "priceVnd"<$2 ELSE "priceVnd"<=$2 END`);
    expect(args.slice(1, 3)).toEqual([500000, true]);
});

it.each([
    ["Quartz Bridge", "quartz bridge"],
    ["Bridge Inspection", "bridge inspection"],
    ["order 17", "order 17"],
    ["name", "name"],
    ["981", "981"],
])("binds %s to the certified per-label SQL rather than aggregate metadata", async (queryText, normalized) => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const branchId = crypto.randomUUID();
    await searchPublicOffers({ query } as unknown as Pool, {
        query: queryText, branchId, mode: "online", candidates: 3, budget: { ceiling: 1000, exclusive: true },
    });
    const [statement, args] = query.mock.calls[0];
    // These tests pin the actual statement; native PostgreSQL fixture receipts separately prove its semantics.
    expect(createHash("sha256").update(statement).digest("hex")).toBe("33128ff6a58ff7acc3dbaac3e524b0c3fbb0a15c3116142dcbbcd31692ba76ee");
    expect(args.slice(0, 4)).toEqual([branchId, 1000, true, normalized]);
    expect(args.slice(6)).toEqual([null, "online", 3]);
    expect(statement).not.toContain("strpos(' '||meta_key||' ',' '||$4||' ')>0) AS exact_meta");
    expect(statement).toContain("AS meta_labels(label)");
    expect(statement).toContain("WHERE strpos(' '||btrim");
});

it("guards malformed array shapes and non-string labels in exact metadata without changing exact_label", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await searchPublicOffers({ query } as unknown as Pool, { query: "sentinel", branchId: crypto.randomUUID() });
    const [statement] = query.mock.calls[0];
    const predicate = statement.slice(statement.indexOf("($4<>'' AND EXISTS"), statement.indexOf("AS exact_meta,"));
    for (const field of ["aliases", "skills", "audience", "tracks"]) {
        expect(predicate).toContain("CASE WHEN jsonb_typeof(learning->'" + field + "')='array' THEN learning->'" + field + "' ELSE '[]'::jsonb END");
    }
    expect(predicate).toContain("SELECT item #>> '{}' AS label");
    expect(predicate).toContain("WHERE jsonb_typeof(item)='string'");
    expect(predicate).toContain("SELECT track->>'name'");
    expect(predicate).toContain("WHERE jsonb_typeof(track->'name')='string'");
    expect(predicate).toContain("UNION ALL SELECT level::text");
    // Legacy exact_label is deliberately separate; this change does not claim complete malformed-row safety.
    expect(statement).toContain("coalesce(learning->'aliases','[]'::jsonb) || coalesce(learning->'skills','[]'::jsonb)");
    expect(statement).toContain("AS exact_label,");
});

it("uses the same guarded metadata predicate in the native-proven selected vector SQL", async () => {
    const post = vi.fn().mockResolvedValue(Response.json({ embeddings: [[1, ...Array(1023).fill(0)]] }));
    vi.stubGlobal("fetch", post);
    const query = vi.fn().mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rows: [] });
    const branchId = crypto.randomUUID();
    await searchPublicOffers({ query } as unknown as Pool, {
        query: "Ivory Lens", branchId, mode: "online", candidates: 3, budget: { ceiling: 1000, exclusive: true },
    }, "http://127.0.0.1:1");
    expect(post).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
    const [statement, args] = query.mock.calls[1];
    expect(createHash("sha256").update(statement).digest("hex")).toBe("7904235950f0fe891af3755420ca20d9c9737e5293e1fceaaca6dc48d566d9ed");
    expect(args.slice(0, 4)).toEqual([branchId, 1000, true, "ivory lens"]);
    expect(args.slice(6, 9)).toEqual([null, "online", 3]);
    expect(statement).toContain("AS labels(item) WHERE jsonb_typeof(item)='string'");
    expect(statement).toContain("AS tracks(track) WHERE jsonb_typeof(track->'name')='string'");
    expect(statement).not.toContain("strpos(' '||meta_key||' ',' '||$4||' ')>0) AS exact_meta");
});
