import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { ThreadType, type API, type Message } from "zca-js";
import { describe, expect, it, vi } from "vitest";
import { createConversationApp } from "./app.js";
import { sendZaloPersonalText, toExternalZaloPersonalText, zaloPersonalConfig } from "./zalo-personal.js";

function userMessage(overrides: Partial<Message> & { data?: Partial<Message["data"]> } = {}): Message {
  const { data, ...rest } = overrides;
  return {
    type: ThreadType.User,
    threadId: "123456789",
    isSelf: false,
    data: {
      actionId: "1",
      msgId: "msg-1",
      cliMsgId: "cli-1",
      msgType: "webchat",
      uidFrom: "123456789",
      idTo: "999",
      dName: "Tester",
      ts: "1700000000000",
      status: 0,
      content: "Xin chào",
      notify: "1",
      ttl: 0,
      userId: "123456789",
      uin: "123456789",
      topOut: "0",
      topOutTimeOut: "0",
      topOutImprTimeOut: "0",
      propertyExt: undefined,
      paramsExt: { countUnread: 0, containType: 0, platformType: 0 },
      cmd: 0,
      st: 0,
      at: 0,
      realMsgId: "msg-1",
      quote: undefined,
      ...data,
    },
    ...rest,
  } as Message;
}

describe("zaloPersonalConfig", () => {
  it("returns undefined when unset or blank", () => {
    expect(zaloPersonalConfig({})).toBeUndefined();
    expect(zaloPersonalConfig({ ZALO_PERSONAL_CREDENTIALS_PATH: "   " })).toBeUndefined();
  });

  it("resolves a configured path", () => {
    expect(zaloPersonalConfig({ ZALO_PERSONAL_CREDENTIALS_PATH: ".local/zalo-personal.json" }))
      .toBe(path.resolve(".local/zalo-personal.json"));
  });
});

describe("toExternalZaloPersonalText", () => {
  it("maps a 1-on-1 inbound text message to ExternalText", () => {
    expect(toExternalZaloPersonalText("999", userMessage())).toEqual({
      channel: "ZALO",
      accountId: "999",
      senderId: "123456789",
      messageId: "msg-1",
      text: "Xin chào",
      timestamp: 1700000000000,
    });
  });

  it("ignores group messages", () => {
    expect(toExternalZaloPersonalText("999", userMessage({ type: ThreadType.Group }))).toBeUndefined();
  });

  it("ignores self-sent messages and messages from own account", () => {
    expect(toExternalZaloPersonalText("999", userMessage({ isSelf: true }))).toBeUndefined();
    expect(toExternalZaloPersonalText("999", userMessage({ data: { uidFrom: "999" } }))).toBeUndefined();
  });

  it("ignores non-string or blank content", () => {
    expect(toExternalZaloPersonalText("999", userMessage({ data: { content: "   " } }))).toBeUndefined();
    expect(toExternalZaloPersonalText("999", userMessage({ data: { content: { title: "img" } as unknown as string } }))).toBeUndefined();
  });

  it("falls back to current timestamp when ts is invalid", () => {
    const before = Date.now();
    const mapped = toExternalZaloPersonalText("999", userMessage({ data: { ts: "not-a-number" } }));
    const after = Date.now();
    expect(mapped?.timestamp).toBeGreaterThanOrEqual(before);
    expect(mapped?.timestamp).toBeLessThanOrEqual(after);
  });
});

describe("sendZaloPersonalText", () => {
  it("returns ZALO_ACCEPTED with receipt on success", async () => {
    const sendMessage = vi.fn<API["sendMessage"]>().mockResolvedValue({ message: { msgId: 42 }, attachment: [] });
    const result = await sendZaloPersonalText({ sendMessage }, "123456789", "Chào bạn");
    expect(sendMessage).toHaveBeenCalledWith({ msg: "Chào bạn" }, "123456789", ThreadType.User);
    expect(result).toEqual({ delivery: "ZALO_ACCEPTED", receipt: "42" });
  });

  it("returns SEND_FAILED when sendMessage rejects", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const sendMessage = vi.fn<API["sendMessage"]>().mockRejectedValue(new Error("boom"));
      const result = await sendZaloPersonalText({ sendMessage }, "123456789", "Chào bạn");
      expect(result).toEqual({ delivery: "SEND_FAILED" });
      expect(errSpy).toHaveBeenCalledWith("conversation.zalo_personal_send_failed");
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe("createConversationApp Zalo conflict guard", () => {
  it("throws when both zalo OA and zaloPersonal are configured", () => {
    const auth = { secret: randomUUID(), issuer: "test-iam", audience: "test-conversation", identityUrl: "https://identity.example.test" };
    expect(() => createConversationApp({} as Pool, auth, {
      branchId: randomUUID(),
      bridgeUrl: "",
      sourceClientId: "",
      sourceClientSecret: "",
      zalo: { oaId: "123", appId: "456", oaSecret: "sec", accessToken: "tok" },
      zaloPersonal: {
        accountId: "999",
        send: async () => ({ delivery: "ZALO_ACCEPTED" }),
        start: () => undefined,
        signal: new AbortController().signal,
      },
    })).toThrow("Configure either Zalo OA or Zalo Personal, not both.");
  });
});
