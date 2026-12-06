import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { bindings, eventPatterns, subjects } from "../infra/deploy/workflows.mjs";
import { loadLearners } from "../infra/deploy/load-learners.mjs";

const [name = "deploy.env", ...options] = process.argv.slice(2);
assert(/^[a-z0-9][a-z0-9.-]*\.env$/.test(name) && options.every(option => ["--load", "--checkout"].includes(option)),
  "Usage: node scripts/init-deploy-env.mjs [NAME.env] [--load] [--checkout]");
const load = options.includes("--load");
const checkout = options.includes("--checkout");
const target = new URL(`../.local/deploy/${name}`, import.meta.url);
const sample = await readFile(new URL("../infra/deploy/.env.example", import.meta.url), "utf8");
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const generators = {
  HEX: () => randomBytes(32).toString("hex"),
  OWNER_PASSWORD: () => "Hub1-" + randomBytes(24).toString("base64url"),
  UUID: randomUUID,
  PRIVATE_KEY: () => Buffer.from(privateKey).toString("base64"),
  PUBLIC_KEY: () => Buffer.from(publicKey).toString("base64"),
};
const studentId = randomUUID();
const grants = Object.fromEntries([studentId, ...(load ? loadLearners.map(learner => learner.id) : [])].map(id => [id, ["DEMO-PYTHON"]]));
const config = sample.replace("DEMO_STUDENT_ID=GENERATE_UUID", `DEMO_STUDENT_ID=${studentId}`)
  .replace(/^STUDENT_COURSE_GRANTS=.*$/m, `STUDENT_COURSE_GRANTS='${JSON.stringify(grants)}'`)
  .replace(/^DEMO_LOAD_STUDENTS=.*$/m, `DEMO_LOAD_STUDENTS=${load}`)
  .replace(/^AUTOMATION_MACHINE_SUBJECTS=.*$/m, `AUTOMATION_MACHINE_SUBJECTS='${JSON.stringify(subjects)}'`)
  .replace(/^AUTOMATION_BINDINGS=.*$/m, `AUTOMATION_BINDINGS='${JSON.stringify(bindings)}'`)
  .replace(/^AUTOMATION_EVENT_PATTERNS=.*$/m, `AUTOMATION_EVENT_PATTERNS='${JSON.stringify(eventPatterns)}'`)
  .replace(/=CHECKOUT_SECRET$/gm, checkout ? "=GENERATE_HEX" : "=")
  .replace(/=GENERATE_([A-Z_]+)$/gm, (_, kind) => "=" + generators[kind]());
await mkdir(new URL("./", target), { recursive: true, mode: 0o700 });
try {
  await writeFile(target, config, { flag: "wx", mode: 0o600 });
  console.log(`Created .local/deploy/${name}`);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(`Kept existing .local/deploy/${name}`);
}
