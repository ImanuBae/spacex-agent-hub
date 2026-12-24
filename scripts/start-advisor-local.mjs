// Start just the local web advisor. Never pull models or boot live adapters.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const host = "127.0.0.1";
const ports = { catalog: 4001, "class-schedule": 4004, conversation: 4007, gateway: 4000, portal: 3000 };
const entries = [];
for (const [service, port] of Object.entries(ports)) {
  const portal = service === "portal";
  const cwd = portal ? "apps/admin-portal" : "services/" + service;
  const env = { ...process.env, ...parseEnv(readFileSync(cwd + (portal ? "/.env.local" : "/.env"), "utf8")) };
  if (!existsSync(cwd + (portal ? "/.next/BUILD_ID" : "/dist/index.js"))) throw Error("Build required: " + service);
  for (const key of Object.keys(env)) {
    if (/^(MESSENGER_|ZALO_|WF12_RESTORE_EXCLUSIONS|OPENROUTER_|RESEND_|SEPAY_)/.test(key)) delete env[key];
  }
  for (const key of [
    "DATABASE_URL",
    "RABBITMQ_URL",
    "IDENTITY_URL",
    "ENROLLMENT_URL",
    "CRM_URL",
    "PAYMENT_URL",
    "AUTOMATION_BRIDGE_URL",
  ]) {
    if (env[key] && ![host, "localhost", "[::1]"].includes(new URL(env[key]).hostname))
      throw Error("Expected local " + key);
  }
  Object.assign(env, {
    HOST: host,
    PORT: String(port),
    NODE_ENV: portal ? "production" : "development",
    NEXT_TELEMETRY_DISABLED: "1",
    PORTAL_ORIGIN: "http://localhost:3000",
    GATEWAY_URL: "http://127.0.0.1:4000",
    CATALOG_URL: "http://127.0.0.1:4001",
    CONVERSATION_URL: "http://127.0.0.1:4007",
    CLASS_URL: "http://127.0.0.1:4004",
    CHAT_LOCAL_MODEL: "qwen3:1.7b",
    WEB_CHAT_CATALOG_REPLIES: "false",
    CATALOG_EMBEDDING_URL: "http://127.0.0.1:56474",
    CHAT_PROVIDER_DATA_POLICY: "blocked",
  });
  await new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(port, host, () => server.close(resolve));
  });
  entries.push({
    service,
    cwd,
    env,
    args: portal
      ? ["../../node_modules/next/dist/bin/next", "start", "-H", host, "-p", String(port)]
      : ["dist/index.js"],
  });
}
for (const [port, model] of [
  [11434, "qwen3:1.7b"],
  [56474, "bge-m3:latest"],
]) {
  try {
    const response = await fetch("http://127.0.0.1:" + port + "/api/tags", {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok && (await response.json()).models.some((m) => m.name === model)) continue;
  } catch {
    // Startup without Ollama must still allow verified catalog advice.
  }
  console.warn(model, "unavailable. Using local fallback. Restart after restoring Ollama.");
  for (const { env } of entries) {
    if (port === 11434) {
      delete env.CHAT_LOCAL_MODEL;
      env.WEB_CHAT_CATALOG_REPLIES = "true";
    } else delete env.CATALOG_EMBEDDING_URL;
  }
}
const children = [];
function stop() {
  for (const child of children) if (child.exitCode === null && !child.killed) child.kill();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
for (const { service, cwd, env, args } of entries) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit", windowsHide: true });
  children.push(child);
  console.log(service, child.pid);
  child.once("exit", (code) => {
    if (!child.killed) {
      console.error(service, "exited", code);
      process.exitCode = 1;
      stop();
    }
  });
}
