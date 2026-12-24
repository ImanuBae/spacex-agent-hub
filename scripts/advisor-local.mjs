// Isolated acceptance only. No broker, live providers or outbound channel adapters.
import pg from "pg";
import { randomUUID } from "node:crypto";
import { createServer, request } from "node:http";
import { createConversationApp } from "../services/conversation/dist/app.js";
import { createLocalAdvisor } from "../services/conversation/dist/local-advisor.js";
import { createApp } from "../services/catalog/dist/app.js";

const host = "127.0.0.1";
if (!/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/.test(process.env.DATABASE_URL ?? ""))
  throw Error("Use an isolated local Postgres");
const { registerCatalogRoutes } = await import("../services/catalog/dist/routes.js");
const config = { secret: randomUUID(), issuer: "test", audience: "test", identityUrl: "http://127.0.0.1:1" };
createApp("catalog", (app) => registerCatalogRoutes(app, config)).listen(45836, host);
const chat = new pg.Pool({ connectionString: process.env.DATABASE_URL.replace(/postgres$/, "chat") });
createConversationApp(chat, config, {
  branchId: randomUUID(),
  bridgeUrl: "http://127.0.0.1:1",
  sourceClientId: "test",
  sourceClientSecret: "test",
  localAI: {
    model: "catalog",
    reply: createLocalAdvisor("", "http://127.0.0.1:45836", "http://127.0.0.1:1", "http://127.0.0.1:45839"),
    signal: new AbortController().signal,
  },
}).listen(45837, host);
createServer((req, res) => {
  const port = req.url.startsWith("/api/v1/chat/") ? 45837 : 45836;
  const proxy = request({ host, port, path: req.url, headers: req.headers, method: req.method }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  proxy.on("error", () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(proxy);
}).listen(45838, host);
