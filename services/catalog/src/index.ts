import { loadConfig } from "@spacex/config";
import { createLogger } from "@spacex/logger";
import { createApp } from "./app.js";
import { registerCatalogRoutes } from "./routes.js";
import { indexOfferBatch, localEmbeddingOrigin } from "./offer-embeddings.js";
import { pool } from "./db/client.js";
import { setTimeout as delay } from "node:timers/promises";
import { pruneStudyHistory, rollover } from "./study-days.js";
import { loadLiveCatalogModels } from "./live-ml.js";

const config = loadConfig();
const logger = createLogger(config.SERVICE_NAME);
const embeddingOrigin = localEmbeddingOrigin(process.env.CATALOG_EMBEDDING_URL);
const liveModels = await loadLiveCatalogModels(process.env);
const shutdown = new AbortController();
if (process.env.CATALOG_LEARNING_SECRET) void (async () => {
  let cleanup = 0;
  while (!shutdown.signal.aborted) {
    let wait = 60_000;
    try {
      if (await rollover(pool) === 100) wait = 250;
      if (Date.now() >= cleanup) {
        await pruneStudyHistory(pool);
        cleanup = Date.now() + 86400000;
      }
    } catch { logger.info("catalog.study_rollover_unavailable", {}); }
    await delay(wait, undefined, { signal: shutdown.signal, ref: false }).catch(() => undefined);
  }
})();
if (embeddingOrigin) void (async () => {
  while (!shutdown.signal.aborted) {
    let wait = 5_000;
    try {
      if (await indexOfferBatch(pool, embeddingOrigin, shutdown.signal)) wait = 250;
    } catch {
      if (shutdown.signal.aborted) break;
      logger.info("catalog.offer_index_unavailable", {});
      wait = 30_000;
    }
    await delay(wait, undefined, { signal: shutdown.signal, ref: false }).catch(() => undefined);
  }
})();
const server = createApp(config.SERVICE_NAME, app => registerCatalogRoutes(app, undefined, undefined, embeddingOrigin, liveModels.m4Ranker, process.env.CLASS_URL, process.env.CLASS_ELIGIBILITY_SECRET, liveModels)).listen(config.PORT, config.HOST, () => {
  logger.info("service.started", { host: config.HOST, port: config.PORT });
});
server.on("error", (error) => {
  logger.error("service.start_failed", { errorName: error.name });
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    shutdown.abort();
    logger.info("service.stopping", { signal });
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
