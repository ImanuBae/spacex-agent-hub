import type { Pool } from "pg";
import { z } from "zod";
import { listedOffer } from "./public-offers.js";

const model = "bge-m3:latest";
const vectors = z.object({ embeddings: z.array(z.array(z.number()).length(1024)) });
const document = "concat_ws(E'\\n', c.name, nullif(c.field,''), c.goal, c.description, c.level, c.learning::text)";
export const offerDocumentHash = `md5(${document})`;
export const embeddingModel = `${model}/public-offer-v1`;

export function localEmbeddingOrigin(value: string | undefined) {
    if (!value) return;
    const url = new URL(value);
    if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) || url.username || url.password) {
        throw new Error("CATALOG_EMBEDDING_URL must be an HTTP loopback origin");
    }
    return url.origin;
}

export async function embedOffers(origin: string, texts: string[], signal: AbortSignal) {
    const response = await fetch(new URL("/api/embed", origin), {
        method: "POST", redirect: "error", signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, input: texts, options: { num_thread: 4 } }),
    });
    if (!response.ok) throw new Error(`Embedding request failed (${response.status})`);
    const { embeddings } = vectors.parse(await response.json());
    if (embeddings.length !== texts.length) throw new Error("Unexpected embedding count");
    return embeddings.map(vector => JSON.stringify(vector));
}

export async function indexOfferBatch(pool: Pool, origin: string, signal: AbortSignal) {
    const { rows } = await pool.query<{ id: string; document: string; hash: string }>(`
        SELECT c.id, ${document} AS document, ${offerDocumentHash} AS hash
        FROM courses c LEFT JOIN catalog_offer_embeddings e ON e.course_id=c.id
        WHERE EXISTS (SELECT 1 FROM course_packages p WHERE p.course_id=c.id AND ${listedOffer})
          AND (e.course_id IS NULL OR e.model<>$1 OR e.content_hash<>${offerDocumentHash})
        ORDER BY c.updated_at DESC,c.id LIMIT 3`, [embeddingModel]);
    if (!rows.length) return 0;
    const vectors = await embedOffers(origin, rows.map(row => row.document),
        AbortSignal.any([signal, AbortSignal.timeout(60_000)]));
    await pool.query(`INSERT INTO catalog_offer_embeddings(course_id,content_hash,model,embedding)
        SELECT c.id,b.content_hash,$4,b.embedding::vector FROM
          unnest($1::uuid[],$2::text[],$3::text[]) AS b(id,content_hash,embedding)
          JOIN courses c ON c.id=b.id AND ${offerDocumentHash}=b.content_hash
        WHERE EXISTS (SELECT 1 FROM course_packages p WHERE p.course_id=c.id AND ${listedOffer})
        ON CONFLICT(course_id) DO UPDATE SET content_hash=EXCLUDED.content_hash,model=EXCLUDED.model,embedding=EXCLUDED.embedding
        WHERE (catalog_offer_embeddings.model,catalog_offer_embeddings.content_hash) IS DISTINCT FROM (EXCLUDED.model,EXCLUDED.content_hash)`,
    [rows.map(row => row.id), rows.map(row => row.hash), vectors, embeddingModel]);
    return rows.length;
}
