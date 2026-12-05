import assert from "node:assert/strict";
import pg from "pg";
import { MachinePrincipalInput } from "@spacex/contracts";
import { hashPassword, verifyPassword } from "../../services/identity/dist/password.js";

const env = process.env;
const scope = (audience, scopes = ["automation:source"]) => ({ audience, scopes });
const principals = [
  ["ENROLLMENT_SOURCE", [scope("enrollment")], ["WF-05", "WF-07", "WF-09"]],
  ["PAYMENT_SOURCE", [scope("payment")], ["WF-06", "WF-07", "WF-09"]],
  ["NOTIFICATION_SOURCE", [scope("notification")], ["WF-10"]],
  ["CHANNEL_CLIENT", [scope("conversation", ["channel:context"])], ["WF-02"]],
  ["REPORTING_SOURCE_CLIENT", [scope("enrollment", ["reporting:source"]), scope("payment", ["reporting:source"])], ["WF-11"]],
];
const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
try {
  for (const [key, grants, workflows] of principals) {
    const input = MachinePrincipalInput.parse({ id: env[`${key}_ID`], grants, workflows });
    const secret = env[`${key}_SECRET`];
    assert(secret?.length >= 32, `Missing ${key} secret`);
    const existing = await pool.query("SELECT secret_hash, active FROM machine_principals WHERE id=$1", [input.id]);
    if (existing.rowCount) {
      const row = existing.rows[0];
      assert(row.active && await verifyPassword(secret, row.secret_hash), `${key} credential does not match the active IAM principal`);
    } else {
      await pool.query("INSERT INTO machine_principals(id, secret_hash, grants, workflows) VALUES($1,$2,$3,$4)",
        [input.id, await hashPassword(secret), JSON.stringify(input.grants), input.workflows]);
    }
  }
} finally { await pool.end(); }
