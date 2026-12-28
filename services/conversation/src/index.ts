import pg from "pg";
import { z } from "zod";
import { authConfig } from "@spacex/auth";
import { connectBroker, dispatchOutbox } from "@spacex/messaging";
import { createConversationApp } from "./app.js";
import { restoreConversationExclusions } from "./erasure.js";
import { createLocalAdvisor } from "./local-advisor.js";
import { createLiveAdvisorNlu, createPinnedPublicCatalogNluBeta } from "./advisor-nlu-real.js";
import { createModelRuntimeTracker } from "@spacex/ml-runtime";
import { messengerConfig } from "./messenger.js";
import { zaloConfig } from "./zalo.js";
import { connectZaloPersonal, zaloPersonalConfig } from "./zalo-personal.js";
const required = (name: string) => { const v = process.env[name]; if (!v) throw new Error(`${name} required`); return v; };
const pool = new pg.Pool({ connectionString: required("DATABASE_URL"), connectionTimeoutMillis: 5000 });
if (process.env.WF12_RESTORE_EXCLUSIONS) await restoreConversationExclusions(pool,process.env.WF12_RESTORE_EXCLUSIONS,process.env.WF12_RESTORE_EXCLUSIONS_SHA256);
const model = process.env.NODE_ENV !== "production" && process.env.CHAT_LOCAL_MODEL;
const shutdown = new AbortController();
const testerId = process.env.MESSENGER_AUTO_REPLY_TESTER_ID;
const publicReplies = z.enum(["true", "false"]).parse(process.env.MESSENGER_PUBLIC_AUTO_REPLY || "false") === "true";
const webCatalogReplies = z.enum(["true", "false"]).parse(process.env.WEB_CHAT_CATALOG_REPLIES || "false") === "true";
const catalogUrl = publicReplies || testerId || webCatalogReplies
  ? new URL(z.url({ protocol: /^https?$/ }).parse(required("CATALOG_URL"))).origin : undefined;
const portalOrigin = publicReplies || testerId || webCatalogReplies ? new URL(required("PORTAL_ORIGIN")) : undefined;
if (portalOrigin && portalOrigin.protocol !== "https:" && !(process.env.NODE_ENV !== "production"
  && !publicReplies && !testerId && portalOrigin.protocol === "http:"
  && ["localhost", "127.0.0.1", "[::1]"].includes(portalOrigin.hostname))) throw new Error("HTTPS PORTAL_ORIGIN required");
const classUrl = process.env.CLASS_URL ?? "http://127.0.0.1:4004";
const messenger = messengerConfig(process.env);
if ((publicReplies || testerId) && !messenger) throw new Error("Messenger must be configured for automatic replies");
const zalo = zaloConfig(process.env);
const zaloPersonalPath = zaloPersonalConfig(process.env);
if (zalo && zaloPersonalPath) throw new Error("Configure either Zalo OA (ZALO_OA_*) or Zalo Personal (ZALO_PERSONAL_CREDENTIALS_PATH), not both.");
const zaloPersonal = zaloPersonalPath ? await connectZaloPersonal(zaloPersonalPath) : undefined;
const m1Tracker = createModelRuntimeTracker("nlu", process.env.ML_MODE_NLU ?? (process.env.WEB_CHAT_PUBLIC_NLU_BETA === "true" ? "on" : "off"));
const liveNlu = webCatalogReplies ? await createLiveAdvisorNlu(process.env, m1Tracker) : undefined;
const publicNluBeta = webCatalogReplies && !liveNlu && !process.env.ML_MODE_NLU
  ? await createPinnedPublicCatalogNluBeta(process.env.WEB_CHAT_PUBLIC_NLU_BETA === "true", process.env.WEB_CHAT_PUBLIC_NLU_ARTIFACT_DIR, m1Tracker)
  : undefined;
const server = createConversationApp(pool, authConfig(), {
  branchId: required("CHAT_BRANCH_ID"), bridgeUrl: required("AUTOMATION_BRIDGE_URL"),
  sourceClientId: required("CHANNEL_CLIENT_ID"), sourceClientSecret: required("CHANNEL_CLIENT_SECRET"),
  modelReady: process.env.AI_FREE_MODEL_READY === "true",
  syntheticProviderPilot: process.env.CHAT_PROVIDER_DATA_POLICY === "synthetic-only",
  crmUrl: process.env.CRM_URL,
  messenger,
  messengerAutoReply: catalogUrl && portalOrigin && (publicReplies || testerId) ? {
    ...(publicReplies ? { openRouterKey: required("MESSENGER_OPENROUTER_API_KEY") } : { testerId: z.string().regex(/^\d{1,32}$/).parse(testerId) }),
    catalogUrl, portalOrigin: portalOrigin.origin, classUrl,
    signal: shutdown.signal,
  } : undefined,
  zalo,
  zaloPersonal: zaloPersonal ? { ...zaloPersonal, signal: shutdown.signal } : undefined,
  localAI: webCatalogReplies && catalogUrl && portalOrigin ? {
    model: "catalog", signal: shutdown.signal, publicCatalogBeta: Boolean(publicNluBeta || liveNlu),
    reply: createLocalAdvisor("", catalogUrl, classUrl, portalOrigin.origin, liveNlu, publicNluBeta),
  } : model ? {
    model, signal: shutdown.signal,
    reply: createLocalAdvisor(model, process.env.CATALOG_URL ?? "http://127.0.0.1:4001", classUrl),
  } : undefined,
  mlStatusProvider: () => [m1Tracker.snapshot()],
  mlStatusSecret: process.env.ML_CONSENT_SECRET,
}).listen(Number(process.env.PORT ?? 4007), process.env.HOST ?? "127.0.0.1");
let broker: Awaited<ReturnType<typeof connectBroker>> | undefined, working = false;
async function tick() {
  if (working) return; working = true;
  try {
    if (broker && !broker.connected) {
      const disconnected = broker;
      broker = undefined;
      await disconnected.close().catch(() => undefined);
    }
    broker ??= await connectBroker(required("RABBITMQ_URL"), () => undefined);
    await dispatchOutbox(pool, e => broker!.publish(e));
  } catch { console.error("conversation.outbox_unavailable"); }
  finally { working = false; }
}
void tick(); const timer = setInterval(() => void tick(), 1000); timer.unref();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => {
  shutdown.abort();
  clearInterval(timer); server.close(() => { void (async () => {
    while (working) await new Promise(r => setTimeout(r, 20)); await broker?.close().catch(() => undefined); await pool.end(); process.exit(0);
  })(); }); setTimeout(() => process.exit(1), 10000).unref();
});
