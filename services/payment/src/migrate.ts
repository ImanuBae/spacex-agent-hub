import {readFile} from "node:fs/promises";
import pg from "pg";
import {messagingSchema} from "@spacex/messaging";
import {erasureProofSchema} from "@spacex/auth";
if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL required");
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL}),c=await pool.connect();
try{await c.query("BEGIN");await c.query("SELECT pg_advisory_xact_lock(40090001)");
await c.query("CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY)");
if(!(await c.query("SELECT 1 FROM schema_migrations WHERE version='0001'")).rowCount){
await c.query(await readFile(new URL("../migrations/0001.sql",import.meta.url),"utf8"));await c.query(messagingSchema);await c.query("INSERT INTO schema_migrations VALUES('0001')");}
if (!(await c.query("SELECT 1 FROM schema_migrations WHERE version='0002'")).rowCount) {
  await c.query(await readFile(new URL("../migrations/0002_adjustments.sql", import.meta.url), "utf8"));
  await c.query("INSERT INTO schema_migrations VALUES('0002')");
}
if (!(await c.query("SELECT 1 FROM schema_migrations WHERE version='0003'")).rowCount) {
  await c.query(erasureProofSchema);
  await c.query("INSERT INTO schema_migrations VALUES('0003')");
}
if (!(await c.query("SELECT 1 FROM schema_migrations WHERE version='0011_excess_review'")).rowCount) {
  await c.query(await readFile(new URL("../migrations/0011_excess_review.sql", import.meta.url), "utf8"));
  await c.query("INSERT INTO schema_migrations VALUES('0011_excess_review')");
}
if (!(await c.query("SELECT 1 FROM schema_migrations WHERE version='0012_online_checkout'")).rowCount) {
  await c.query(await readFile(new URL("../migrations/0012_online_checkout.sql", import.meta.url), "utf8"));
  await c.query("INSERT INTO schema_migrations VALUES('0012_online_checkout')");
}
await c.query("COMMIT");console.log("Payment migration completed");
}catch(error){await c.query("ROLLBACK");throw error;}finally{c.release();await pool.end();}
