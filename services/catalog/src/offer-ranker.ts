import type { PublicOfferSearch } from "@spacex/contracts";

// Both functions are server dependencies, never request parameters. Until the live
// consent and quality gates are met, only isolated synthetic tests may inject them.
export type OfferScope = Readonly<{ courseId: string; packageId: string; branchId: string }>;
export type OfferEligibilityFact = OfferScope & {
    available: boolean;
    scheduleFits: boolean;
    funnelReady: boolean;
    verifiedAtMs?: number;
    validUntilMs?: number;
};
const canonicalId = (value: unknown): value is string =>
    typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

export type RankerCandidate = {
    courseId: string;
    packageId: string;
    priceVnd: number;
    sessionCount?: number;
    sellable: boolean;
    deliveryModes: string[];
    learning?: { prerequisites?: string[]; requires?: string[] } | null;
};

export type RankingFields = {
    courseId: string;
    packageId: string;
    exact_title: boolean;
    exact_label: boolean;
    exact_meta: boolean;
    exact_title_length: number;
    exact_field: boolean;
    keyword_score: string | number;
    title_hits: string | number;
    branch_ids: string[];
    self_study?: boolean;
};

export type ClassEligibilityLookup = (
    input: PublicOfferSearch,
    offers: readonly RankerCandidate[],
    fields: readonly RankingFields[],
) => Promise<ReadonlyMap<string, OfferEligibilityFact> | undefined>;

export type OfferRanker = {
    dataset: "synthetic";
    mode: "off" | "shadow" | "on";
    eligibility?: (scope: OfferScope) => OfferEligibilityFact | undefined;
    verifyClassEligibility?: ClassEligibilityLookup;
    score: (features: readonly number[]) => number;
};

const protectedRow = (f: RankingFields) => f.exact_title || f.exact_label || f.exact_meta || f.exact_field;

export function validateSlateForRanking<T extends RankerCandidate>(
    offers: readonly T[], fields: readonly RankingFields[], input: PublicOfferSearch, ranker: OfferRanker,
): boolean {
    if (process.env.NODE_ENV !== "test" || ranker.dataset !== "synthetic" ||
        (ranker.mode !== "on" && ranker.mode !== "shadow") || input.codes || !input.query.trim() ||
        offers.length < 2 || offers.length > 60 || offers.length !== fields.length) return false;
    const { budget, branchId, mode } = input;
    // A complete, contiguous prefix of SQL priority evidence is immutable.
    let tailSeen = false;
    for (const f of fields) {
        if ([f.exact_title, f.exact_label, f.exact_meta, f.exact_field].some(v => typeof v !== "boolean") ||
            !Number.isSafeInteger(f.exact_title_length) ||
            (f.exact_title ? f.exact_title_length <= 0 : f.exact_title_length !== 0)) return false;
        if (protectedRow(f)) { if (tailSeen) return false; }
        else tailSeen = true;
    }
    // Prerequisite resolution and learning path order belong to the advisor.
    if (!canonicalId(branchId)) return false;
    const seen = new Set<string>();
    for (const [i, offer] of offers.entries()) {
        const { branch_ids, exact_title, courseId, packageId } = fields[i];
        if (!canonicalId(offer.courseId) || !canonicalId(offer.packageId) ||
            courseId !== offer.courseId || packageId !== offer.packageId || seen.has(packageId)) return false;
        seen.add(packageId);
        if (typeof exact_title !== "boolean" || !Array.isArray(branch_ids) || branch_ids.some(id => !canonicalId(id)) ||
            (branch_ids.length && !branch_ids.includes(branchId)) || offer.sellable !== true ||
            !Number.isSafeInteger(offer.priceVnd) || offer.priceVnd <= 0 ||
            (budget && (budget.exclusive ? offer.priceVnd >= budget.ceiling : offer.priceVnd > budget.ceiling)) ||
            !offer.deliveryModes?.length || (mode && !offer.deliveryModes.includes(mode)) ||
            offer.learning?.prerequisites?.length || offer.learning?.requires?.length) return false;
    }
    return true;
}

export function rerank<T extends RankerCandidate>(
    offers: T[], fields: RankingFields[], input: PublicOfferSearch, ranker: OfferRanker,
): T[] {
    try {
        if (!validateSlateForRanking(offers, fields, input, ranker) || typeof ranker.eligibility !== "function") return offers;
        const start = performance.now();
        const { budget, branchId } = input;
        // Owner facts may permit scoring, never mutate the SQL slate. A blocked,
        // foreign, mismatched or unknown fact causes whole-slate fallback; only the
        // authoritative owner may remove rows before they reach this scorer.
        for (const offer of offers) {
            const scope = Object.freeze({ courseId: offer.courseId, packageId: offer.packageId, branchId });
            const fact = ranker.eligibility(scope);
            if (!fact || fact.courseId !== scope.courseId || fact.packageId !== scope.packageId ||
                fact.branchId !== scope.branchId || fact.available !== true ||
                fact.scheduleFits !== true || fact.funnelReady !== true) return offers;
        }
        // SQL priority rows have already been validated. Leave that prefix untouched.
        const tail: { offer: T; score: number }[] = [];
        for (const [i, offer] of offers.entries()) {
            const { keyword_score, title_hits, branch_ids } = fields[i];
            if (protectedRow(fields[i])) {
                if (tail.length) return offers;
                continue;
            }
            if (!/^\d+$/.test(String(keyword_score)) || !/^\d+$/.test(String(title_hits))) return offers;
            const lexical = Number(keyword_score), hits = Number(title_hits);
            if (!Number.isSafeInteger(lexical) || lexical < 0 || !Number.isSafeInteger(hits) || hits < 0 ||
                performance.now() - start >= 5) return offers;
            // Synthetic LambdaRank feature order. All scored rows are available, non-exact.
            const score = ranker.score([0, lexical, hits, offer.priceVnd, Number(!!budget),
                budget ? offer.priceVnd / budget.ceiling : 0, 1, 0, Number(branch_ids.length > 0),
                Number(offer.deliveryModes.length === 1)]);
            if (!Number.isFinite(score)) return offers;
            tail.push({ offer, score });
        }
        if (ranker.mode !== "on" || performance.now() - start >= 5) return offers;
        return [...offers.slice(0, offers.length - tail.length), ...tail.sort((a, b) => b.score - a.score).map(x => x.offer)];
    } catch {
        return offers;
    }
}
