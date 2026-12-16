import { pool } from "./client.js";
import { indexOfferBatch, localEmbeddingOrigin } from "../offer-embeddings.js";

try {
    const origin = localEmbeddingOrigin(process.env.CATALOG_EMBEDDING_URL);
    if (!origin) throw new Error("CATALOG_EMBEDDING_URL is required");
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
    await pool.query(`CREATE TABLE IF NOT EXISTS catalog_offer_embeddings (
        course_id uuid PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
        content_hash text NOT NULL,
        model text NOT NULL,
        embedding vector(1024) NOT NULL
    )`);
    const signal = new AbortController().signal;
    let total = 0;
    for (let count = await indexOfferBatch(pool, origin, signal); count; count = await indexOfferBatch(pool, origin, signal)) {
        total += count;
    }
    console.log(`Catalog offer embeddings ready (${total} processed).`);
} finally {
    await pool.end();
}
