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

export async function searchPublicOffers(pool: Pool, { query, branchId, budget }: PublicOfferSearch, embeddingOrigin?: string) {
    const normalized = fold(query);
    const topic = normalized.replace(/\b(lop dang mo|con (?:cho|may cho)|thanh toan|hoc phi|dang ky|noi dung|ky nang|kien thuc)\b/g, " ")
        .replace(/\bdata\b/g, "du lieu").replace(/\bdatabase\b/g, "co so du lieu")
        .replace(/\btri tue nhan tao\b/g, "ai")
        .replace(/\b(?:math|mathematics|toan hoc)\b/g, "toan")
        .split(" ").filter(word => word && !stopWords.has(word));
    const terms = [...new Set(topic)].slice(0, 24);

    async function ranked(vector?: string) {
        const args = [branchId, budget?.ceiling ?? null, budget?.exclusive ?? false, normalized, terms, topic.join(" ")];
        const { rows } = await pool.query(`WITH visible AS (
            SELECT p.id AS "packageId", p.name AS "packageName", p.price_vnd AS "priceVnd", p.session_count AS "sessionCount",
                c.id AS "courseId", c.name AS "courseName", c.goal, c.description, c.field, ${sellableOffer} AS sellable,
                ${foldSql("c.field")} AS field_key, ${vector ? `${offerDocumentHash}` : "NULL"} AS content_hash
            FROM course_packages p JOIN courses c ON c.id=p.course_id
            WHERE ${listedOffer} AND (cardinality(c.branch_ids)=0 OR $1::uuid=ANY(c.branch_ids))
        ), eligible AS (
            SELECT DISTINCT ON ("courseId") * FROM visible
            WHERE $2::bigint IS NULL OR (sellable AND CASE WHEN $3 THEN "priceVnd"<$2 ELSE "priceVnd"<=$2 END)
            ORDER BY "courseId",sellable DESC,"priceVnd","packageId"
        ), documents AS (
            SELECT eligible.*,${foldSql('"courseName"')} AS title_key,${foldSql("goal")} AS goal_key,
                ${foldSql("description")} AS description_key,
                ${vector ? "1-(e.embedding <=> $7::vector)" : "NULL::double precision"} AS similarity
            FROM eligible ${vector ? `LEFT JOIN catalog_offer_embeddings e
                ON e.course_id="courseId" AND e.content_hash=eligible.content_hash AND e.model=$8` : ""}
        ), matches AS (
            SELECT documents.*,hits.*,
                strpos(' '||$4||' ',' '||title_key||' ')>0 AS exact_title,
                ($6<>'' AND $6=field_key) AS exact_field
            FROM documents CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE strpos(' '||title_key||' ',' '||term||' ')>0) AS title_hits,
                    count(*) FILTER (WHERE strpos(' '||goal_key||' ',' '||term||' ')>0) AS goal_hits,
                    count(*) FILTER (WHERE strpos(' '||description_key||' ',' '||term||' ')>0) AS description_hits,
                    count(*) FILTER (WHERE strpos(' '||title_key||' '||goal_key||' '||description_key||' '||field_key||' ',' '||term||' ')>0) AS all_hits
                FROM unnest($5::text[]) AS term
            ) hits
        ), scored AS (
            SELECT *, CASE WHEN cardinality($5::text[])>0 AND all_hits>=ceil(cardinality($5::text[])*0.65)
                THEN title_hits*5+goal_hits*4+description_hits*2
                    + CASE WHEN strpos(' '||goal_key||' ',' '||$6||' ')>0 THEN 8 ELSE 0 END
                    + CASE WHEN strpos(' '||title_key||' ',' '||$6||' ')>0 THEN 12 ELSE 0 END
                ELSE 0 END AS keyword_score, max(similarity) OVER () AS best_similarity
            FROM matches
        )
        SELECT "courseId","courseName","packageId","packageName","priceVnd","sessionCount",sellable,
            left(CASE WHEN description_hits>0 AND goal_hits=0 AND title_hits=0 AND NOT exact_field
                THEN description ELSE goal END,180) AS reason
        FROM scored
        WHERE exact_title OR exact_field OR (
            NOT EXISTS (SELECT 1 FROM visible WHERE $6<>'' AND field_key=$6)
            AND (keyword_score>0 OR (similarity>=0.50 AND similarity>=best_similarity-0.045)
                OR (cardinality($5::text[])=0 AND $2::bigint IS NOT NULL))
        )
        ORDER BY exact_title DESC,CASE WHEN exact_title THEN length(title_key) ELSE 0 END DESC,exact_field DESC,
            CASE WHEN exact_field THEN 0 ELSE keyword_score + greatest(0,coalesce(similarity,0)-0.45)*100 END DESC,
            sellable DESC,"priceVnd","courseName","courseId" LIMIT 3`,
        vector ? [...args, vector, embeddingModel] : args);
        return rows.map(row => ({ ...row, priceVnd: Number(row.priceVnd) }));
    }

    if (embeddingOrigin && terms.length) {
        try {
            const { rowCount } = await pool.query("SELECT 1 FROM catalog_offer_embeddings WHERE model=$1 LIMIT 1", [embeddingModel]);
            if (rowCount) {
                const [vector] = await embedOffers(embeddingOrigin, [query], AbortSignal.timeout(2_200));
                return await ranked(vector);
            }
        } catch {
            // The model or optional index can be unavailable during startup and upgrades.
        }
    }
    return ranked();
}
