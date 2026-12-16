import { randomUUID } from "node:crypto";
import { HttpError } from "@spacex/http";
import type { PoolClient } from "pg";

export interface ExternalText {
  channel: "FACEBOOK" | "ZALO";
  accountId: string;
  senderId: string;
  messageId: string;
  text: string;
  timestamp: number;
}

export async function storeExternalText(c: PoolClient, branchId: string, input: ExternalText, automatic: false | "tester" | "public" = false) {
  const prefix = input.channel === "FACEBOOK" ? "messenger" : "zalo";
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`${prefix}:${input.accountId}:${input.senderId}`]);
  let thread = (await c.query(`SELECT id,session_id,branch_id,version FROM conversations
    WHERE channel=$1 AND external_account_id=$2 AND external_user_id=$3 FOR UPDATE`,
    [input.channel, input.accountId, input.senderId])).rows[0];
  const first = !thread;
  if (first) {
    const sid = randomUUID();
    // A provider identity has no web guest bearer token.
    await c.query("INSERT INTO chat_sessions(id,token_hash,branch_id) VALUES($1,$2,$3)", [sid, `${prefix}:${sid}`, branchId]);
    thread = (await c.query(`INSERT INTO conversations(id,session_id,branch_id,mode,channel,external_account_id,external_user_id)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,session_id,branch_id,version`,
      [randomUUID(), sid, branchId, automatic ? "AI" : "HUMAN", input.channel, input.accountId, input.senderId])).rows[0];
  }
  if (thread.branch_id !== branchId) throw new HttpError(409, "CHANNEL_BRANCH", "The channel branch has changed");
  const id = randomUUID();
  const saved = await c.query(`INSERT INTO chat_messages(id,conversation_id,dedup_key,direction,sender,text,delivery,conversation_version)
    VALUES($1,$2,$3,'IN','GUEST',$4,'RECEIVED',$5) ON CONFLICT(conversation_id,dedup_key) DO NOTHING`,
    [id, thread.id, `${prefix}:${input.messageId}`, input.text, thread.version + 1]);
  if (!saved.rowCount) return;
  const { rows: [next] } = await c.query(`UPDATE conversations SET watermark=watermark+1,version=version+1,updated_at=clock_timestamp(),
    external_last_inbound_at=greatest(external_last_inbound_at,least(clock_timestamp(),$2::timestamptz)),
    mode=CASE WHEN $4 AND owner_id IS NULL AND (error_code IS NULL OR error_code='MODEL_ERROR') THEN 'AI' ELSE mode END,
    error_code=CASE WHEN $4 AND owner_id IS NULL AND error_code='MODEL_ERROR' THEN NULL ELSE error_code END,
    local_reply_pending=($3 AND owner_id IS NULL AND (mode='AI' OR ($4 AND (error_code IS NULL OR error_code='MODEL_ERROR'))))
    WHERE id=$1 RETURNING id,version`,
    [thread.id, new Date(input.timestamp), Boolean(automatic), automatic === "public"]);
  return { messageId: id, thread: next, sessionId: thread.session_id, first };
}
