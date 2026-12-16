import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "@spacex/http";
import { z } from "zod";
import type { ExternalText } from "./external-chat.js";

const pageId = z.string().regex(/^\d{1,32}$/);
const settings = z.object({
  pageId, pageToken: z.string().min(1), appSecret: z.string().min(1),
  verifyToken: z.string().min(1), graphVersion: z.string().regex(/^v\d+\.\d+$/),
});
export type MessengerConfig = z.infer<typeof settings>;
export function messengerConfig(env: NodeJS.ProcessEnv) {
  if (!env.MESSENGER_PAGE_ID && !env.MESSENGER_PAGE_TOKEN && !env.MESSENGER_APP_SECRET && !env.MESSENGER_VERIFY_TOKEN) return;
  const result = settings.safeParse({ pageId: env.MESSENGER_PAGE_ID, pageToken: env.MESSENGER_PAGE_TOKEN,
    appSecret: env.MESSENGER_APP_SECRET, verifyToken: env.MESSENGER_VERIFY_TOKEN, graphVersion: env.MESSENGER_GRAPH_VERSION });
  if (!result.success) throw new Error("Incomplete Messenger configuration. Check MESSENGER_* settings.");
  return result.data;
}
export const messengerPath = "/webhooks/messenger";
const forbidden = () => new HttpError(403, "MESSENGER_FORBIDDEN", "Messenger verification failed");
function matches(actual: unknown, expected: string) {
  if (typeof actual !== "string") return false;
  const value = Buffer.from(actual), secret = Buffer.from(expected);
  return value.length === secret.length && timingSafeEqual(value, secret);
}
export function messengerChallenge(config: MessengerConfig, query: Record<string, unknown>) {
  if (query["hub.mode"] !== "subscribe" || !matches(query["hub.verify_token"], config.verifyToken)) throw forbidden();
  return z.string().min(1).max(256).parse(query["hub.challenge"]);
}
const envelope = z.object({ object: z.literal("page"), entry: z.array(z.object({
  id: z.string(), messaging: z.array(z.unknown()).optional(),
})) });
const incomingText = z.object({
  sender: z.object({ id: pageId }), recipient: z.object({ id: pageId }),
  timestamp: z.number().int().positive().max(8640000000000000),
  message: z.object({ mid: z.string().min(1).max(512), text: z.string().min(1), is_echo: z.boolean().optional() }),
});
export function readMessengerEvents(config: MessengerConfig, raw: unknown, signature?: string) {
  if (!Buffer.isBuffer(raw)) throw forbidden();
  const expected = "sha256=" + createHmac("sha256", config.appSecret).update(raw).digest("hex");
  if (!matches(signature, expected)) throw forbidden();
  let body: unknown;
  try { body = JSON.parse(raw.toString("utf8")); }
  catch { throw new HttpError(400, "INVALID_JSON", "Invalid Messenger JSON"); }
  const messages: ExternalText[] = [];
  for (const entry of envelope.parse(body).entry) {
    if (entry.id !== config.pageId) continue;
    for (const item of entry.messaging ?? []) {
      const parsed = incomingText.safeParse(item);
      if (!parsed.success) continue;
      const event = parsed.data;
      if (event.recipient.id === config.pageId && event.sender.id !== config.pageId && !event.message.is_echo) {
        messages.push({ channel: "FACEBOOK", accountId: config.pageId, senderId: event.sender.id,
          messageId: event.message.mid, text: event.message.text, timestamp: event.timestamp });
      }
    }
  }
  return messages;
}

export async function sendMessengerText(config: MessengerConfig, recipient: string, text: string) {
  try {
    const response = await fetch(`https://graph.facebook.com/${config.graphVersion}/${config.pageId}/messages`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { authorization: `Bearer ${config.pageToken}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_type: "RESPONSE", recipient: { id: recipient }, message: { text } }),
    });
    if (response.status >= 400 && response.status < 500) return { delivery: "SEND_FAILED" } as const;
    if (response.ok) {
      const receipt = z.object({ recipient_id: z.literal(recipient), message_id: z.string().min(1).max(512) }).safeParse(await response.json());
      if (receipt.success) return { delivery: "META_ACCEPTED", receipt: receipt.data.message_id } as const;
    }
  } catch { /* The request may already have reached Meta. */ }
  return { delivery: "SEND_UNKNOWN" } as const;
}
