import { createClassEligibilityLookup } from "./class-eligibility.js";
import { rerank, validateSlateForRanking, type OfferRanker } from "./offer-ranker.js";
import type { Pool } from "pg";
import type { PublicOfferSearch } from "@spacex/contracts";
import { embedOffers, embeddingModel, offerDocumentHash } from "./offer-embeddings.js";
import { listedOffer, sellableOffer } from "./public-offers.js";

const stopWords = new Set(`a anh chi ad ban ben co cua duoc em gi giup hay hoc hoi khong ko khoa
    la lop linh minh mang mon muon nao nay nghe nhi nhe nhung nen noi tim toi tu ve vien
    cho dang can cung gioi thieu den mot cac con mo voi bao nhieu tien lich phi gia khai giang
    biet lien quan email phone personal information`.split(/\s+/));

const fold = (text: string) => text.normalize("NFD").toLowerCase().replaceAll("đ", "d").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const foldSql = (column: string) => String.raw`btrim(regexp_replace(regexp_replace(replace(lower(normalize(${column},NFD)),'đ','d'), U&'[\0300-\036f]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))`;

let warming: Promise<void> | undefined;

export async function searchPublicOffers(pool: Pool, input: PublicOfferSearch, embeddingOrigin?: string, ranker?: OfferRanker, classUrl?: string, classEligibilitySecret?: string) {
    const { query, branchId, budget, candidates = 3, codes, mode } = input;
    const scoring = Boolean(ranker && (ranker.allowProduction === true || (process.env.NODE_ENV === "test" && ranker.dataset === "synthetic")) &&
        (ranker.mode === "on" || ranker.mode === "shadow") && !codes && candidates > 3);
    const normalized = fold(query);
    const topic = normalized.replace(/\b(lop dang mo|con (?:cho|may cho)|thanh toan|hoc phi|dang ky|noi dung|ky nang|kien thuc)\b/g, " ")
        .replace(/\bdata\b/g, "du lieu").replace(/\bdatabase\b/g, "co so du lieu")
        .replace(/\btri tue nhan tao\b/g, "ai")
        .replace(/\b(?:math|mathematics|toan hoc)\b/g, "toan")
        .split(" ").filter(word => word && !stopWords.has(word));
    const terms = [...new Set(topic)].slice(0, 24);

    async function ranked(vector?: string, expand = false) {
        const args = [branchId, budget?.ceiling ?? null, budget?.exclusive ?? false, normalized, terms, topic.join(" "), codes ?? null, mode ?? null, candidates];
        const { rows } = await pool.query(`WITH visible AS (
            SELECT p.id AS "packageId", p.name AS "packageName", p.price_vnd AS "priceVnd", p.session_count AS "sessionCount",
                c.id AS "courseId", c.name AS "courseName", c.code AS "courseCode", c.goal, c.description, c.field, c.learning, c.level, c.delivery_modes AS "deliveryModes",
                ${scoring ? "c.branch_ids, p.self_study, " : ""}${foldSql("concat_ws(' ',c.learning->'aliases',c.learning->'skills',c.learning->'tracks',c.learning->'audience',c.level)")} AS meta_key, ${sellableOffer} AS sellable,
                ${foldSql("c.field")} AS field_key, ${vector ? `${offerDocumentHash}` : "NULL"} AS content_hash
            FROM course_packages p JOIN courses c ON c.id=p.course_id
            WHERE ($7::text[] IS NULL OR c.code=ANY($7)) AND ($8::text IS NULL OR $8=ANY(c.delivery_modes)) AND ${listedOffer} AND (cardinality(c.branch_ids)=0 OR $1::uuid=ANY(c.branch_ids))
        ), eligible AS (
            SELECT DISTINCT ON ("courseId") * FROM visible
            WHERE $2::bigint IS NULL OR ($9>3 AND "courseCode" LIKE 'OER-%' AND NOT sellable) OR (sellable AND CASE WHEN $3 THEN "priceVnd"<$2 ELSE "priceVnd"<=$2 END)
            ORDER BY "courseId",sellable DESC,"priceVnd","packageId"
        ), documents AS (
            SELECT eligible.*,${foldSql('"courseName"')} AS title_key,${foldSql("goal")} AS goal_key,
                ${foldSql("description")} AS description_key,
                ${vector ? "1-(e.embedding <=> $10::vector)" : "NULL::double precision"} AS similarity
            FROM eligible ${vector ? `LEFT JOIN catalog_offer_embeddings e
                ON e.course_id="courseId" AND e.content_hash=eligible.content_hash AND e.model=$11` : ""}
        ), matches AS (
            SELECT documents.*,hits.*,
                strpos(' '||$4||' ',' '||title_key||' ')>0 AS exact_title,
                EXISTS (SELECT 1 FROM jsonb_array_elements_text(
                    coalesce(learning->'aliases','[]'::jsonb) || coalesce(learning->'skills','[]'::jsonb)
                ) AS labels(label) WHERE ${foldSql("label")}=$4) AS exact_label,
                ($4<>'' AND EXISTS (
                    SELECT 1 FROM (
                        SELECT item #>> '{}' AS label FROM jsonb_array_elements(
                            CASE WHEN jsonb_typeof(learning->'aliases')='array' THEN learning->'aliases' ELSE '[]'::jsonb END ||
                            CASE WHEN jsonb_typeof(learning->'skills')='array' THEN learning->'skills' ELSE '[]'::jsonb END ||
                            CASE WHEN jsonb_typeof(learning->'audience')='array' THEN learning->'audience' ELSE '[]'::jsonb END
                        ) AS labels(item) WHERE jsonb_typeof(item)='string'
                        UNION ALL
                        SELECT track->>'name' FROM jsonb_array_elements(
                            CASE WHEN jsonb_typeof(learning->'tracks')='array' THEN learning->'tracks' ELSE '[]'::jsonb END
                        ) AS tracks(track) WHERE jsonb_typeof(track->'name')='string'
                        UNION ALL SELECT level::text
                    ) AS meta_labels(label)
                    WHERE strpos(' '||${foldSql("label")}||' ',' '||$4||' ')>0
                )) AS exact_meta,
                ($6<>'' AND $6=field_key) AS exact_field
            FROM documents CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE strpos(' '||title_key||' ',' '||term||' ')>0) AS title_hits,
                    count(*) FILTER (WHERE strpos(' '||goal_key||' ',' '||term||' ')>0) AS goal_hits,
                    count(*) FILTER (WHERE strpos(' '||description_key||' ',' '||term||' ')>0) AS description_hits,
                    count(*) FILTER (WHERE strpos(' '||title_key||' '||goal_key||' '||description_key||' '||field_key||' '||meta_key||' ',' '||term||' ')>0) AS all_hits
                FROM unnest($5::text[]) AS term
            ) hits
        ), scored AS (
            SELECT *, CASE WHEN cardinality($5::text[])>0 AND ${expand ? "(all_hits>=2 AND (title_hits>0 OR goal_hits>0))" : "all_hits>=ceil(cardinality($5::text[])*0.65)"}
                THEN all_hits+title_hits*5+goal_hits*4+description_hits*2
                    + CASE WHEN strpos(' '||goal_key||' ',' '||$6||' ')>0 THEN 8 ELSE 0 END
                    + CASE WHEN strpos(' '||title_key||' ',' '||$6||' ')>0 THEN 12 ELSE 0 END
                ELSE 0 END AS keyword_score, max(similarity) OVER () AS best_similarity
            FROM matches
        )
        SELECT learning,level,"deliveryModes","courseId","courseName","courseCode","packageId","packageName","priceVnd","sessionCount",sellable,
            ${scoring ? "exact_title,exact_label,exact_meta,CASE WHEN exact_title THEN length(title_key) ELSE 0 END AS exact_title_length,exact_field,keyword_score,title_hits,branch_ids,self_study, " : ""}left(CASE WHEN description_hits>0 AND goal_hits=0 AND title_hits=0 AND NOT exact_meta AND NOT exact_field
                THEN description ELSE goal END,180) AS reason
        FROM scored
        WHERE $7 IS NOT NULL OR exact_meta OR exact_title OR exact_field OR (
            NOT EXISTS (SELECT 1 FROM visible WHERE $6<>'' AND field_key=$6)
            AND (keyword_score>0 OR (similarity>=0.50 AND similarity>=best_similarity-0.045)
                OR (cardinality($5::text[])=0 AND $2::bigint IS NOT NULL))
        )
        ORDER BY exact_title DESC,exact_label DESC,exact_meta DESC,CASE WHEN exact_title THEN length(title_key) ELSE 0 END DESC,exact_field DESC,
            CASE WHEN exact_field THEN 0 ELSE keyword_score + greatest(0,coalesce(similarity,0)-0.45)*100 END DESC,
            sellable DESC,"priceVnd","courseName","courseId" LIMIT $9::int`,
        vector ? [...args, vector, embeddingModel] : args);
        if (scoring) {
            const offers = rows.map(({ exact_title: _title, exact_label: _label, exact_meta: _meta,
                exact_title_length: _length, exact_field: _field, keyword_score: _score, title_hits: _hits,
                branch_ids: _branches, self_study: _selfStudy, ...offer }) => ({ ...offer, priceVnd: Number(offer.priceVnd) }));
            return { offers, privateFields: rows };
        }
        return { offers: rows.map(row => ({ ...row, priceVnd: Number(row.priceVnd) })), privateFields: undefined };
    }

    // Only rank the final SQL branch. Lexical lookahead and vector selection use
    // the same unmodified public SQL rows as OFF mode.
    async function finish(selected: Awaited<ReturnType<typeof ranked>>) {
        if (ranker?.allowProduction && ranker.mode === "shadow") {
            setImmediate(() => { void evaluate(selected, ranker).catch(() => ranker.tracker?.recordError("SHADOW_EXCEPTION")); });
            return selected.offers;
        }
        return evaluate(selected, ranker);
    }

    async function evaluate(selected: Awaited<ReturnType<typeof ranked>>, ranker?: OfferRanker) {
        if (!scoring || !selected.privateFields || !ranker) return selected.offers;
        const baseline = selected.offers;
        try {
            // Only fill an empty search. The second pass must pass all Class and scorer checks.
            const expand = ranker.catalogOverlap && terms.length >= 2 && !baseline.length;
            if (expand) {
                // Query expansion has not passed relevance acceptance on the live catalog.
                // Keep the rule result for ON; shadow may still collect aggregate comparisons.
                if (ranker.mode === "on") {
                    ranker.tracker?.recordFallback("EXPANSION_RELEVANCE_UNVERIFIED");
                    return baseline;
                }
                selected = await ranked(undefined, true);
                if (!selected.privateFields) return baseline;
                ranker = { ...ranker, originalOrder: [] };
            }
            if (!validateSlateForRanking(selected.offers, selected.privateFields, input, ranker)) {
                ranker.tracker?.recordIneligible("SLATE_INVALID");
                return baseline;
            }
            const lookup = ranker.verifyClassEligibility ?? (classUrl ? createClassEligibilityLookup(classUrl, {secret:classEligibilitySecret}) : undefined);
            if (lookup) {
                const facts = await lookup(input, selected.offers, selected.privateFields);
                if (!facts || facts.size !== selected.offers.length) {
                    ranker.tracker?.recordFallback("ELIGIBILITY_WITNESS_UNAVAILABLE_OR_STALE");
                    return baseline;
                }
                const isFresh = (fact: ReturnType<typeof facts.get>) => {
                    const now = Date.now();
                    return !!fact && typeof fact.verifiedAtMs === "number" && typeof fact.validUntilMs === "number" &&
                        Number.isFinite(fact.verifiedAtMs) && Number.isFinite(fact.validUntilMs) &&
                        now >= fact.verifiedAtMs && now < fact.validUntilMs;
                };
                if (!selected.offers.every(o => isFresh(facts.get(o.packageId)))) {
                    ranker.tracker?.recordFallback("ELIGIBILITY_WITNESS_UNAVAILABLE_OR_STALE");
                    return baseline;
                }
                const extraCheck = ranker.eligibility;
                const effectiveRanker: OfferRanker = {
                    ...ranker,
                    eligibility(scope) {
                        const fact = facts.get(scope.packageId);
                        if (!fact || !isFresh(fact) || fact.courseId !== scope.courseId || fact.packageId !== scope.packageId ||
                            fact.branchId !== scope.branchId || fact.available !== true ||
                            fact.scheduleFits !== true || fact.funnelReady !== true) return undefined;
                        if (extraCheck) {
                            const extra = extraCheck(scope);
                            if (!extra || extra.courseId !== scope.courseId || extra.packageId !== scope.packageId ||
                                extra.branchId !== scope.branchId || extra.available !== true ||
                                extra.scheduleFits !== true || extra.funnelReady !== true) return undefined;
                        }
                        return fact;
                    },
                };
                const ranked = rerank(selected.offers, selected.privateFields, input, effectiveRanker);
                if (!selected.offers.every(o => isFresh(facts.get(o.packageId)))) {
                    ranker.tracker?.recordFallback("ELIGIBILITY_WITNESS_UNAVAILABLE_OR_STALE");
                    return baseline;
                }
                // rerank returns its input by reference on every fallback.
                if (ranked === selected.offers) return baseline;
                return expand ? ranked.slice(0, 3) : ranked;
            }

            return rerank(selected.offers, selected.privateFields, input, ranker);
        } catch {
            ranker.tracker?.recordError("RANKER_LOOKUP_EXCEPTION");
            return baseline;
        }
    }

    if (embeddingOrigin && !codes && terms.length) {
        // Exact Catalog matches already have priority. Do not queue a model for those advisor lookups.
        const lexical = candidates > 3 ? await ranked() : undefined;
        if (lexical?.offers.some(o => [o.courseName, ...(o.learning?.aliases ?? []), ...(o.learning?.skills ?? []),
            ...(o.learning?.tracks ?? []).map((track: { name: string }) => track.name)]
            .some(label => fold(label) === normalized))) return finish(lexical);
        try {
            const { rowCount } = await pool.query("SELECT 1 FROM catalog_offer_embeddings WHERE model=$1 LIMIT 1", [embeddingModel]);
            if (rowCount && !warming) {
                const timeout = AbortSignal.timeout(1_200);
                const input = terms.filter(term => !/\d{6}/.test(term)).join(" ");
                if (!input) return finish(lexical ?? await ranked());
                const [vector] = await embedOffers(embeddingOrigin, [input], timeout).catch(error => {
                    // A cold Ollama cancels model loading when the first query times out.
                    if (timeout.aborted && !warming) {
                        warming = embedOffers(embeddingOrigin, ["SQL"], AbortSignal.timeout(60_000))
                            .then(() => {}, () => {}).finally(() => { warming = undefined; });
                    }
                    throw error;
                });
                return finish(await ranked(vector));
            }
        } catch {
            // The model or optional index can be unavailable during startup and upgrades.
        }
        if (lexical) return finish(lexical);
    }
    return finish(await ranked());
}
