import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rerank, type OfferRanker } from "./offer-ranker.js";
import { searchPublicOffers } from "./offer-search.js";

const branchId = randomUUID();
const input = { branchId, query: "python", candidates: 48, mode: "online" as const };
const offers = [350000, 650000, 900000].map(priceVnd => ({
    courseId: randomUUID(), packageId: randomUUID(), priceVnd, sellable: true, deliveryModes: ["online"],
}));
const fields = offers.map((o, i) => ({
    courseId:o.courseId, packageId:o.packageId,
    branch_ids: [branchId], keyword_score: "18", title_hits: "1", exact_title: i === 0, exact_label: false, exact_meta: false, exact_field: false, exact_title_length: i === 0 ? 7 : 0,
}));
const facts = { available: true, scheduleFits: true, funnelReady: true };
const stage: OfferRanker = { dataset: "synthetic", mode: "on", eligibility: scope => ({...scope,...facts}), score: f => f[3] };
// Semantic fixtures must not depend on CI executor scheduling. The explicit
// timeout case below overrides this monotonic clock with an elapsed 6 ms.
beforeEach(() => { vi.spyOn(performance, "now").mockReturnValue(0); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("runs expanded retrieval in shadow, keeping an empty SQL response unchanged", async () => {
    const rows = offers.map((o, i) => ({ ...o, priceVnd: String(o.priceVnd), ...fields[i] }));
    const query = vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows});
    const score = vi.fn(stage.score);
    const result = await searchPublicOffers({query} as unknown as Pool, {...input,query:"lap trinh python"},
        undefined,{...stage,score,mode:"shadow",allowProduction:true,catalogOverlap:true});
    expect(query).toHaveBeenCalledTimes(1);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain("all_hits>=2 AND (title_hits>0 OR goal_hits>0)");
    expect(score).toHaveBeenCalledTimes(2);
    expect(result).toEqual([]);
});

it("keeps an empty SQL response when pilot expansion relevance is unverified", async () => {
    const extra = {...offers[1], courseId:randomUUID(), packageId:randomUUID(), priceVnd:1000000};
    const rows = [...offers,extra].map(o => ({...fields[1],...o}));
    const verified = new Map(rows.map(o => [o.packageId, {
        ...facts, branchId, courseId:o.courseId, packageId:o.packageId, verifiedAtMs:Date.now()-50, validUntilMs:Date.now()+10000,
    }]));
    const search = (patch:Partial<OfferRanker> = {}) => {
        const query = vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows});
        return searchPublicOffers({query} as unknown as Pool, {...input,query:"lap trinh python"}, undefined,
            {...stage,allowProduction:true,catalogOverlap:true,verifyClassEligibility:async()=>verified,...patch});
    };
    expect(await search()).toEqual([]);
    expect(await search({verifyClassEligibility:undefined})).toEqual([]);
    expect(await search({verifyClassEligibility:async()=>undefined})).toEqual([]);
    expect(await search({score:()=>NaN})).toEqual([]);
    verified.get(extra.packageId)!.available=false;
    expect(await search()).toEqual([]);
});

it("keeps SQL leader and stronger lexical groups; pilot only changes ties", () => {
    const pilot = {...stage, allowProduction:true, catalogOverlap:true};
    const evidence = fields.map((f,i) => ({...f, exact_title:false, exact_title_length:0, keyword_score:i===0? "20":"18"}));
    expect(rerank(offers,evidence,input,pilot)).toEqual([offers[0],offers[2],offers[1]]);
    const unequal = evidence.map((f,i)=>({...f,keyword_score:String(20-i)}));
    expect(rerank(offers,unequal,input,pilot)).toBe(offers);
});

it("ranks the eligible SQL tail only, preserving exact titles and hiding private fields", async () => {
    const score = vi.fn(stage.score);
    const rows = offers.map((o, i) => ({ ...o, priceVnd: String(o.priceVnd), ...fields[i] }));
    const query = vi.fn(async () => ({ rows }));
    const result = await searchPublicOffers({ query } as unknown as Pool, {
        ...input, budget: { ceiling: 1000000, exclusive: true },
    }, undefined, { ...stage, score });
    expect(result).toEqual([offers[0], offers[2], offers[1]]);
    expect(score.mock.calls).toEqual([[[0, 18, 1, 650000, 1, 0.65, 1, 0, 1, 1]], [[0, 18, 1, 900000, 1, 0.9, 1, 0, 1, 1]]]);
});

it("does not score when the slate fails hard constraints or lacks server evidence", () => {
    const score = vi.fn(stage.score);
    const ranker = { ...stage, score };
    for (const patch of [{ sellable: false }, { deliveryModes: ["onsite"] },
        { learning: { requires: ["SQL"] } }, { learning: { prerequisites: ["PY-01"] } }]) {
        const slate = offers.map((o, i) => i === 2 ? { ...o, ...patch } : o);
        expect(rerank(slate, fields, input, ranker)).toBe(slate);
    }
    for (const eligibility of [undefined, { ...facts, funnelReady: false }])
        expect(rerank(offers, fields, input, { ...ranker, eligibility: scope => eligibility && ({...scope,...eligibility}) })).toBe(offers);
    for (const conflict of [{ ...facts, scheduleFits: false }, { ...facts, available: false }]) {
        const eligibility: OfferRanker["eligibility"] = scope => ({...scope,...(scope.packageId === offers[2].packageId ? conflict : facts)});
        expect(rerank(offers, fields, input, { ...ranker, eligibility })).toBe(offers);
        expect(rerank(offers, fields, input, { ...ranker, eligibility, mode: "shadow" })).toBe(offers);
    }
    expect(rerank(offers, fields, { ...input, branchId: randomUUID() }, ranker)).toBe(offers);
    expect(rerank(offers, fields, { ...input, budget: { ceiling: 900000, exclusive: true } }, ranker)).toBe(offers);
    expect(rerank(offers, fields, { ...input, codes: ["PY"] }, ranker)).toBe(offers);
    expect(score).not.toHaveBeenCalled();
});

it("preserves SQL order on a tie, timeout, invalid score or inference failure", () => {
    for (const score of [() => NaN, () => 1, () => { throw Error(); }])
        expect(rerank(offers, fields, input, { ...stage, score })).toEqual(offers);
    vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValue(6);
    expect(rerank(offers, fields, input, stage)).toBe(offers);
});

it("does not surface shadow scores or run synthetic models in production", () => {
    const score = vi.fn(stage.score);
    expect(rerank(offers, fields, input, { ...stage, mode: "shadow", score })).toBe(offers);
    expect(rerank(offers, fields, input, { ...stage, mode: "off", score })).toBe(offers);
    vi.stubEnv("NODE_ENV", "production");
    expect(rerank(offers, fields, input, { ...stage, score })).toBe(offers);
    expect(score).toHaveBeenCalledTimes(2);
});

it("preserves every protected SQL priority prefix and rejects incomplete or noncontiguous evidence", () => {
    const slate = Array.from({length:6},(_,i)=>({...offers[0],packageId:randomUUID(),priceVnd:100000+i*10000}));
    const evidence = slate.map((o,i)=>({
        ...fields[1],courseId:o.courseId,packageId:o.packageId,exact_title:i===0,exact_title_length:i===0?5:0,
        exact_label:i===1,exact_meta:i===2,exact_field:i===3,
    }));
    const score=vi.fn(stage.score);
    expect(rerank(slate,evidence,input,{...stage,score})).toEqual([...slate.slice(0,4),slate[5],slate[4]]);
    expect(score).toHaveBeenCalledTimes(2);
    score.mockClear();
    expect(rerank(slate,[...evidence.slice(0,4),evidence[5],evidence[3]],input,{...stage,score})).toBe(slate);
    expect(rerank(slate,evidence.map((f,i)=>i===0?{...f,exact_title_length:0}:f),input,{...stage,score})).toBe(slate);
    expect(score).not.toHaveBeenCalled();
});

it("chooses the vector branch before invoking model scoring exactly once for its tail", async () => {
    const lexical = offers.map((o,i)=>({...o,...fields[i],courseName:"Other "+i}));
    const selected = offers.map((o,i)=>({...o,...fields[i],courseName:"Selected "+i}));
    const query = vi.fn().mockResolvedValueOnce({rows:lexical}).mockResolvedValueOnce({rowCount:1}).mockResolvedValueOnce({rows:selected});
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({embeddings:[Array(1024).fill(.1)]})));
    const score=vi.fn(stage.score);
    const result=await searchPublicOffers({query} as unknown as Pool,input,"http://127.0.0.1:11434",{...stage,score});
    expect(result.map(o=>o.courseName)).toEqual(["Selected 0","Selected 2","Selected 1"]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(score).toHaveBeenCalledTimes(2);
});

it("never removes any protected or tail row and rejects foreign or position-mismatched owner evidence atomically", () => {
    const score=vi.fn(stage.score);
    for(const offer of offers) for(const patch of [{available:false},{scheduleFits:false},{funnelReady:false},
        {courseId:randomUUID()},{packageId:randomUUID()},{branchId:randomUUID()}]){
        const eligibility: OfferRanker["eligibility"] = scope => ({...scope,...facts,...(scope.packageId===offer.packageId?patch:{})});
        expect(rerank(offers,fields,input,{...stage,score,eligibility})).toBe(offers);
    }
    expect(rerank(offers,[fields[1],fields[0],fields[2]],input,{...stage,score})).toBe(offers);
    expect(rerank(offers,[fields[0],fields[2],fields[1]],input,{...stage,score})).toBe(offers);
    expect(score).not.toHaveBeenCalled();
});
