import assert from "node:assert/strict";
import pg from "pg";
import { MachinePrincipalInput } from "@spacex/contracts";
import { hashPassword, verifyPassword } from "../../services/identity/dist/password.js";
import { groups } from "./workflows.mjs";

const env = process.env;
const scope = (audience, scopes = ["automation:source"]) => ({ audience, scopes });
const principals = [
  ["ENROLLMENT_SOURCE", [scope("enrollment")], ["WF-05", "WF-07", "WF-09"]],
  ["PAYMENT_SOURCE", [scope("payment")], ["WF-06", "WF-07", "WF-09"]],
  ["NOTIFICATION_SOURCE", [scope("notification")], ["WF-10"]],
  ["CHANNEL_CLIENT", [scope("conversation", ["channel:context"])], ["WF-02"]],
  ["REPORTING_SOURCE_CLIENT", [scope("enrollment", ["reporting:source"]), scope("payment", ["reporting:source"])], ["WF-11"]],
].map(([key, grants, workflows]) => ({ id: env[`${key}_ID`], secret: env[`${key}_SECRET`], grants, workflows, key }));
for (const group of groups) {
  if (env[group.secret]) principals.push({ id: group.id, key: group.secret, secret: env[group.secret], grants: group.grants,
    workflows: group.records.map(record => record.workflowId) });
}
const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
try {
  for (const { id, key, secret, grants, workflows } of principals) {
    const input = MachinePrincipalInput.parse({ id, grants, workflows });
    assert(secret?.length >= 32, `Missing ${key} secret`);
    const existing = await pool.query("SELECT secret_hash, active, grants, workflows FROM machine_principals WHERE id=$1", [input.id]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      assert(row.active && await verifyPassword(secret, row.secret_hash), `${key} credential does not match the active IAM principal`);
      assert.deepEqual(row.grants, input.grants, `${key} IAM grants differ from the release`);
      assert.deepEqual(row.workflows, input.workflows, `${key} IAM workflows differ from the release`);
    } else {
      await pool.query("INSERT INTO machine_principals(id, secret_hash, grants, workflows) VALUES($1,$2,$3,$4)",
        [input.id, await hashPassword(secret), JSON.stringify(input.grants), input.workflows]);
    }
  }
} finally { await pool.end(); }
