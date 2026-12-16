import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError } from "@spacex/http";
import { z } from "zod";
import type { ExternalText } from "./external-chat.js";

const zaloId = z.string().regex(/^\d{1,32}$/);
const settings = z.object({ oaId: zaloId, appId: zaloId, oaSecret: z.string().min(1), accessToken: z.string().min(1) });
export type ZaloConfig = z.infer<typeof settings>;
export const zaloPath = "/webhooks/zalo";

export function zaloConfig(env: NodeJS.ProcessEnv) {
  const values = { oaId: env.ZALO_OA_ID, appId: env.ZALO_APP_ID, oaSecret: env.ZALO_OA_SECRET, accessToken: env.ZALO_OA_ACCESS_TOKEN };
  if (!Object.values(values).some(Boolean)) return;
  const result = settings.safeParse(values);
  if (!result.success) throw new Error("Incomplete Zalo OA configuration. Check ZALO_* settings.");
  return result.data;
}

const signedEvent = z.object({ app_id: zaloId, timestamp: z.string().regex(/^\d{1,16}$/), event_name: z.string() });
const textEvent = z.object({
  sender: z.object({ id: zaloId }), recipient: z.object({ id: zaloId }),
  message: z.object({ text: z.string().min(1), msg_id: z.string().min(1).max(512) }),
});
const forbidden = () => new HttpError(403, "ZALO_FORBIDDEN", "Zalo webhook verification failed");

export function readZaloEvent(config: ZaloConfig, raw: unknown, signature?: string): ExternalText | undefined {
  if (!Buffer.isBuffer(raw) || !signature || !/^mac=[a-f0-9]{64}$/.test(signature)) throw forbidden();
  let body: unknown;
  try { body = JSON.parse(raw.toString("utf8")); }
  catch { throw new HttpError(400, "INVALID_JSON", "Invalid Zalo JSON"); }
  const envelope = signedEvent.parse(body);
  const expected = createHash("sha256").update(config.appId).update(raw).update(envelope.timestamp).update(config.oaSecret).digest();
  if (envelope.app_id !== config.appId || !timingSafeEqual(expected, Buffer.from(signature.slice(4), "hex"))) throw forbidden();
  if (envelope.event_name !== "user_send_text") return;
  const input = textEvent.parse(body), timestamp = Number(envelope.timestamp);
  if (input.recipient.id !== config.oaId || input.sender.id === config.oaId || timestamp <= 0 || timestamp > 8640000000000000) return;
  return { channel: "ZALO", accountId: config.oaId, senderId: input.sender.id,
    messageId: input.message.msg_id, text: input.message.text, timestamp };
}

export async function sendZaloText(config: ZaloConfig, recipient: string, text: string) {
  try {
    const response = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { access_token: config.accessToken, "content-type": "application/json" },
      body: JSON.stringify({ recipient: { user_id: recipient }, message: { text } }),
    });
    if (response.status >= 400 && response.status < 500) return { delivery: "SEND_FAILED" } as const;
    if (response.ok) {
      const result = z.object({ error: z.number(), data: z.unknown().optional() }).safeParse(await response.json());
      if (result.success) {
        if (result.data.error !== 0) return { delivery: "SEND_FAILED" } as const;
        const receipt = z.object({ user_id: z.literal(recipient), message_id: z.string().min(1).max(512) }).safeParse(result.data.data);
        if (receipt.success) return { delivery: "ZALO_ACCEPTED", receipt: receipt.data.message_id } as const;
      }
    }
  } catch { /* The request may already have reached Zalo. */ }
  return { delivery: "SEND_UNKNOWN" } as const;
}
