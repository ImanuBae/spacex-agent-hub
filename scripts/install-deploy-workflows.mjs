import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { groups } from "../infra/deploy/workflows.mjs";

const [envFile, project, ...options] = process.argv.slice(2);
assert(envFile && project && /^[a-z0-9][a-z0-9_-]*$/.test(project) && (options.length === 0 || options.join() === "--publish"),
  "Usage: node scripts/install-deploy-workflows.mjs ENV_FILE COMPOSE_PROJECT [--publish]");
const env = parseEnv(readFileSync(envFile, "utf8"));
const root = new URL("../", import.meta.url);
const compose = ["compose", "--env-file", envFile, "-f", fileURLToPath(new URL("compose.deploy.yml", root)), "-p", project];
const services = { 4002: "identity", 4004: "class-schedule", 4005: "crm", 4006: "automation-bridge", 4008: "enrollment", 4009: "payment", 4010: "notification", 4011: "reporting" };
const workflows = [], credentials = [], publishable = [];

for (const { id, secret, records } of groups) {
  assert(env[secret]?.length >= 32, `Set ${secret} in the env file used by identity before importing`);
  for (const record of records) {
    const canonical = readFileSync(new URL(record.file, root), "utf8");
    assert.equal(createHash("sha256").update(canonical).digest("hex"), record.sha256, record.file);
    const bound = canonical.replaceAll(/http:\/\/host\.docker\.internal:(\d+)\//g, (_, port) => {
      assert(services[port], `No Compose service for ${port}`);
      return `http://${services[port]}:${port}/`;
    });
    assert(!bound.includes("host.docker.internal"), record.file);
    const [workflow] = JSON.parse(bound);
    assert(workflow.id === record.id && workflow.active === false && !workflow.activeVersionId, record.file);
    assert(workflow.nodes.some(node => node.credentials?.httpCustomAuth?.id === record.credentialId), record.file);
    workflows.push(workflow);
    credentials.push({ id: record.credentialId, name: record.credential, type: "httpCustomAuth",
      data: { json: JSON.stringify({ body: { clientId: id, clientSecret: env[secret] } }) } });
    if (id !== "deploy-erasure") publishable.push(workflow.id);
  }
}

function docker(args, input, operation) {
  const result = spawnSync("docker", [...compose, ...args], { encoding: "utf8", input, timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  assert.equal(result.status, 0, `${operation} failed (${result.error?.code ?? result.status})`);
  return result.stdout.trim();
}
function database(query) {
  return docker(["exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "n8n", "-c", query], undefined, "Read n8n registry");
}
function ids(entries) {
  return entries.map(({ id }) => {
    assert(/^[A-Za-z0-9_-]+$/.test(id));
    return `'${id}'`;
  }).join(",");
}
function importMissing(kind, entries) {
  if (!entries.length) return;
  const script = 'set -eu; umask 077; file=$(mktemp); trap \'rm -f "$file"\' EXIT; cat > "$file"; n8n "$1" "--input=$file"';
  docker(["exec", "-T", "n8n", "sh", "-c", script, "sh", `import:${kind}`], JSON.stringify(entries), `Import ${kind}`);
}
const installed = () => JSON.parse(database(`SELECT coalesce(json_agg(json_build_object('id',w.id,'active',w.active,'nodes',w.nodes,'connections',w.connections,
  'publishedByUser', EXISTS (SELECT 1 FROM workflow_publish_history h JOIN "user" u ON u.id=h."userId"
    WHERE h."workflowId"=w.id AND h."versionId"=w."activeVersionId" AND h.event='activated' AND u.email IS NOT NULL AND NOT u.disabled))), '[]')
  FROM workflow_entity w WHERE w.id IN (${ids(workflows)})`));
const credentialIds = () => new Set(database(`SELECT id FROM credentials_entity WHERE type='httpCustomAuth' AND length(data)>0 AND id IN (${ids(credentials)})`).split(/\r?\n/));
function validate(existing) {
  for (const current of existing) {
    const expected = workflows.find(workflow => workflow.id === current.id);
    const same = isDeepStrictEqual(current.nodes, expected.nodes) && isDeepStrictEqual(current.connections, expected.connections);
    assert(same, `Workflow ${current.id} differs from the release. Review it in n8n before importing or publishing.`);
  }
}

// The pinned n8n editor API records the publishing user for scheduled triggers.
async function publishWithOwner() {
  const { readFileSync } = require("node:fs");
  const { setup, email, password, ids } = JSON.parse(readFileSync(0, "utf8"));
  let cookie = "";
  async function request(path, body) {
    const response = await fetch("http://127.0.0.1:5678/rest" + path, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(20000),
      headers: { cookie, ...body && { "content-type": "application/json" } }, body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) cookie = cookies.map(value => value.split(";", 1)[0]).join("; ");
    return (await response.json()).data;
  }
  if (setup) await request("/owner/setup", { email, password, firstName: "Workflow", lastName: "Owner" });
  else await request("/login", { emailOrLdapLoginId: email, password });
  if (!cookie) throw new Error("Owner authentication did not return a session");
  for (const id of ids) {
    const path = `/workflows/${id}`;
    let workflow = await request(path);
    if (workflow.active || workflow.activeVersionId) workflow = await request(path + "/deactivate", { expectedChecksum: workflow.checksum });
    await request(path + "/activate", { versionId: workflow.versionId, expectedChecksum: workflow.checksum });
  }
}
const existing = installed();
validate(existing);
const knownCredentials = credentialIds();
const missingCredentials = credentials.filter(({ id }) => !knownCredentials.has(id));
const missingWorkflows = workflows.filter(({ id }) => !existing.some(workflow => workflow.id === id));
importMissing("credentials", missingCredentials);
importMissing("workflow", missingWorkflows);
const current = installed();
assert.equal(current.length, workflows.length);
const credentialIdsOnce = credentialIds();
assert(credentials.every(({ id }) => credentialIdsOnce.has(id)));
validate(current);
assert(current.filter(({ id }) => missingWorkflows.some(workflow => workflow.id === id)).every(workflow => !workflow.active));
if (options.includes("--publish")) {
  const pending = current.filter(workflow => publishable.includes(workflow.id) && !workflow.publishedByUser).map(workflow => workflow.id);
  if (pending.length) {
    const { N8N_OWNER_EMAIL: email, N8N_OWNER_PASSWORD: password } = env;
    assert(email && password, "Set N8N_OWNER_EMAIL and N8N_OWNER_PASSWORD for this instance, or publish the workflows in its private editor");
    const setup = database(`SELECT NOT EXISTS (SELECT 1 FROM "user" WHERE "roleSlug"='global:owner' AND email IS NOT NULL)`) === "t";
    const script = `(${publishWithOwner.toString()})().catch(error => { console.error(error.message); process.exitCode = 1; });`;
    docker(["exec", "-T", "n8n", "node", "-e", script], JSON.stringify({ setup, email, password, ids: pending }), "Publish workflows as owner");
    assert(installed().filter(workflow => publishable.includes(workflow.id)).every(workflow => workflow.active && workflow.publishedByUser), "Publication history missing the active owner");
  }
}
console.log(JSON.stringify({ workflows: workflows.length, credentials: credentials.length, importedWorkflows: missingWorkflows.length,
  importedCredentials: missingCredentials.length, active: installed().filter(workflow => workflow.active).map(workflow => workflow.id) }));
