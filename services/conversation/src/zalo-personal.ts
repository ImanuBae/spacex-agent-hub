import { readFile } from "node:fs/promises";
import path from "node:path";
import { ThreadType, Zalo, type API, type Credentials, type Message } from "zca-js";
import { z } from "zod";
import type { ExternalText } from "./external-chat.js";

const cookieRecord = z.record(z.string(), z.unknown());
const credentialsSchema = z.object({
  imei: z.string().min(1),
  userAgent: z.string().min(1),
  cookie: z.union([
    z.array(cookieRecord).min(1),
    z.object({ url: z.string().min(1), cookies: z.array(cookieRecord).min(1) }),
  ]),
  language: z.string().min(1).optional(),
});

export interface ZaloPersonalClient {
  accountId: string;
  send(recipient: string, text: string): Promise<{ delivery: "ZALO_ACCEPTED" | "SEND_FAILED" | "SEND_UNKNOWN"; receipt?: string }>;
  start(onMessage: (message: ExternalText) => Promise<void>, signal: AbortSignal): void;
}

export function zaloPersonalConfig(env: NodeJS.ProcessEnv): string | undefined {
  const value = env.ZALO_PERSONAL_CREDENTIALS_PATH?.trim();
  if (!value) return undefined;
  return path.resolve(value);
}

export function toExternalZaloPersonalText(accountId: string, message: Message): ExternalText | undefined {
  if (message.type !== ThreadType.User || message.isSelf) return undefined;
  const content = message.data.content;
  if (typeof content !== "string" || !content.trim()) return undefined;
  const senderId = String(message.data.uidFrom || message.threadId || "").trim();
  if (!senderId || senderId === accountId) return undefined;
  const messageId = String(message.data.msgId || message.data.cliMsgId || "").trim();
  if (!messageId || messageId.length > 512) return undefined;
  const rawTs = Number(message.data.ts);
  const timestamp = Number.isFinite(rawTs) && rawTs > 0 && rawTs <= 8640000000000000 ? rawTs : Date.now();
  return { channel: "ZALO", accountId, senderId, messageId, text: content, timestamp };
}

export async function sendZaloPersonalText(api: Pick<API, "sendMessage">, recipient: string, text: string) {
  try {
    const result = await api.sendMessage({ msg: text }, recipient, ThreadType.User);
    const rawId = result.message?.msgId;
    const receipt = rawId !== undefined && rawId !== null ? String(rawId) : undefined;
    if (receipt && receipt.length > 0 && receipt.length <= 512) {
      return { delivery: "ZALO_ACCEPTED", receipt } as const;
    }
    return { delivery: "ZALO_ACCEPTED" } as const;
  } catch {
    console.error("conversation.zalo_personal_send_failed");
    return { delivery: "SEND_FAILED" } as const;
  }
}

export async function connectZaloPersonal(credentialsPath: string): Promise<ZaloPersonalClient> {
  const raw = await readFile(credentialsPath, "utf8");
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new Error("Invalid JSON in ZALO_PERSONAL_CREDENTIALS_PATH.");
  }
  const parsed = credentialsSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new Error("Invalid Zalo Personal credentials file. Re-run zalo:login.");
  }
  const credentials: Credentials = {
    imei: parsed.data.imei,
    userAgent: parsed.data.userAgent,
    cookie: parsed.data.cookie as Credentials["cookie"],
    ...(parsed.data.language ? { language: parsed.data.language } : {}),
  };
  const zalo = new Zalo({ selfListen: false, checkUpdate: false });
  const api = await zalo.login(credentials);
  const accountId = api.getOwnId() || api.getContext().uid;
  if (!accountId) {
    throw new Error("Could not determine Zalo Personal account ID after login.");
  }
  return {
    accountId,
    send: (recipient, text) => sendZaloPersonalText(api, recipient, text),
    start(onMessage, signal) {
      api.listener.on("message", message => {
        const external = toExternalZaloPersonalText(accountId, message);
        if (!external) return;
        void onMessage(external).catch(() => {
          console.error("conversation.zalo_personal_inbound_error");
        });
      });
      api.listener.on("error", () => {
        console.error("conversation.zalo_personal_listener_error");
      });
      api.listener.on("closed", code => {
        console.error(`conversation.zalo_personal_listener_closed:${code}`);
      });
      api.listener.start();
      signal.addEventListener("abort", () => {
        try {
          api.listener.stop();
        } catch {
          /* Listener may already be closed. */
        }
      }, { once: true });
    },
  };
}
