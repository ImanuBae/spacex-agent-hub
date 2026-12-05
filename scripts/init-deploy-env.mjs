import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const target = new URL("../.local/deploy/deploy.env", import.meta.url);
const sample = await readFile(new URL("../infra/deploy/.env.example", import.meta.url), "utf8");
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const generators = {
  HEX: () => randomBytes(32).toString("hex"),
  UUID: randomUUID,
  PRIVATE_KEY: () => Buffer.from(privateKey).toString("base64"),
  PUBLIC_KEY: () => Buffer.from(publicKey).toString("base64"),
};
const studentId = randomUUID();
const config = sample.replace("DEMO_STUDENT_ID=GENERATE_UUID", `DEMO_STUDENT_ID=${studentId}`)
  .replace("${DEMO_STUDENT_ID}", studentId)
  .replace(/=GENERATE_([A-Z_]+)$/gm, (_, kind) => "=" + generators[kind]());
await mkdir(new URL("./", target), { recursive: true, mode: 0o700 });
try {
  await writeFile(target, config, { flag: "wx", mode: 0o600 });
  console.log("Created .local/deploy/deploy.env");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Kept existing .local/deploy/deploy.env");
}
