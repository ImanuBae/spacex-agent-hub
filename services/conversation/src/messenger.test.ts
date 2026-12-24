import { createHash, createHmac, randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import pg from "pg";
import { expect, it, vi } from "vitest";
import { signAccessToken, verifyAccessToken } from "@spacex/auth";
import { createConversationApp } from "./app.js";
import { messengerPath, type MessengerConfig } from "./messenger.js";
import { zaloPath, type ZaloConfig } from "./zalo.js";
import { openRouterMessengerReply } from "./messenger-advisor.js";

const messenger: MessengerConfig = {
  pageId: String(randomInt(1e12, 1e13)), appSecret: "synthetic-signing-secret", verifyToken: "synthetic-verify-token",
  pageToken: "synthetic-page-token", graphVersion: "v27.0",
};
const databaseUrl = process.env.MESSENGER_TEST_DATABASE_URL;
it("hands an explicit staff request over without sending it to OpenRouter", async () => {
  const network = vi.spyOn(globalThis, "fetch");
  try {
    expect(await openRouterMessengerReply("Cho mình gặp nhân viên", "", new AbortController().signal)).toEqual({ errorCode: "HANDOFF" });
    expect(network).not.toHaveBeenCalled();
  } finally { network.mockRestore(); }
});
it("rejects course recommendations from the Messenger clarification tool", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [{ function: {
      name: "advise_learner", arguments: JSON.stringify({ action: "courses", text: "", selections: [1] }),
    } }] } }] })));
  try {
    const reply = await openRouterMessengerReply("Gợi ý khóa học", "synthetic", new AbortController().signal);
    expect(reply).toEqual({ errorCode: "MODEL_ERROR" });
  } finally { vi.unstubAllGlobals(); }
});
const zalo: ZaloConfig = { appId: "147", oaId: messenger.pageId, oaSecret: "synthetic-oa-signing-key", accessToken: "synthetic-oa-token" };

// Run against an isolated database with the Conversation migrations applied.
it.skipIf(!databaseUrl)("verifies and deduplicates both channels, then routes replies to the correct provider", async () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const identityUrl = "https://identity.example.test";
  const auth = { secret: randomUUID(), issuer: "test-iam", audience: "test-conversation", identityUrl };
  const branchId = randomUUID();
  const nativeFetch = globalThis.fetch;
  const shutdown = new AbortController();
  const aiPackage = randomUUID(), sqlPackage = randomUUID();
  const publicOffers = [
    { packageId: aiPackage, courseId: randomUUID(), courseName: "Nhập môn AI với Python", packageName: "Gói AI", sellable: false },
    { packageId: sqlPackage, courseId: randomUUID(), courseName: "Cơ sở dữ liệu với SQL", packageName: "Gói SQL", sellable: true },
  ].map(item => ({ ...item, sessionCount: 1, priceVnd: 900_000, reason: "Mục tiêu khóa học." }));
  const catalog = vi.fn(async (_input: unknown, _init?: RequestInit) => Response.json({ data: publicOffers }));
  const send = vi.fn(async (_input: unknown, _init?: RequestInit) => Response.json({ recipient_id: "456", message_id: "outbound.1" }));
  const autoSend = vi.fn(async (_input: unknown, _init?: RequestInit) => Response.json({ recipient_id: "987", message_id: "automatic.1" }));
  const sendZalo = vi.fn(async (_input: unknown, _init?: RequestInit) => Response.json({ error: 0, data: { user_id: "456", message_id: "zalo.1" } }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === `${identityUrl}/api/v1/auth/introspect`) {
      const token = new Headers(init?.headers).get("authorization")!.slice(7);
      return Response.json({ data: await verifyAccessToken(token, auth) });
    }
    if (url === `https://graph.facebook.com/v27.0/${messenger.pageId}/messages`) {
      return (JSON.parse(init?.body as string).recipient.id === "987" ? autoSend : send)(url, init);
    }
    if (url === "https://catalog.example.test/internal/catalog/offer-search") return catalog(url, init);
    if (url === "https://openapi.zalo.me/v3.0/oa/message/cs") return sendZalo(url, init);
    return nativeFetch(url, init);
  });
  const server = createConversationApp(pool, auth, {
    branchId, bridgeUrl: "", sourceClientId: "", sourceClientSecret: "", messenger, zalo,
    messengerAutoReply: { testerId: "987", catalogUrl: "https://catalog.example.test",
      portalOrigin: "https://portal.example.test", signal: shutdown.signal },
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test listener");
    const origin = `http://127.0.0.1:${address.port}`;
    const call = (path: string, init?: RequestInit) => nativeFetch(origin + path, init);
    const challenge = `${messengerPath}?hub.mode=subscribe&hub.challenge=hello&hub.verify_token=`;
    expect((await call(challenge + "wrong")).status).toBe(403);
    expect(await (await call(challenge + messenger.verifyToken)).text()).toBe("hello");

    async function inbound(mid: string, timestamp: number, sender = "456", options: { echo?: boolean; signature?: string; text?: string } = {}) {
      const body = JSON.stringify({ object: "page", entry: [{ id: messenger.pageId, messaging: [{
        sender: { id: sender }, recipient: { id: messenger.pageId }, timestamp,
        message: { mid, text: options.text ?? "Xin tư vấn Python", is_echo: options.echo },
      }] }] });
      const signed = "sha256=" + createHmac("sha256", messenger.appSecret).update(body).digest("hex");
      return call(messengerPath, {
        method: "POST", body, headers: { "content-type": "application/json", "x-hub-signature-256": options.signature ?? signed },
      });
    }
    const timestamp = Date.now();
    expect((await inbound("forged", timestamp, "456", { signature: "sha256=invalid" })).status).toBe(403);
    const delivery = await Promise.all([inbound("unique.inbound", timestamp), inbound("unique.inbound", timestamp)]);
    expect(delivery.map(response => response.status)).toEqual([200, 200]);
    expect((await inbound("echo", timestamp, "456", { echo: true })).status).toBe(200);
    expect((await inbound("expired", timestamp - 25 * 3600000, "789")).status).toBe(200);

    const staff = await signAccessToken({ id: randomUUID(), role: "admissions", branchIds: [branchId] }, randomUUID(), auth);
    const other = await signAccessToken({ id: randomUUID(), role: "admissions", branchIds: [randomUUID()] }, randomUUID(), auth);
    const mailbox = "/api/v1/conversations";
    const authorized = (path: string, token: string, body?: object) => call(path, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const listing = (await (await authorized(mailbox, staff)).json()).data;
    expect(listing).toHaveLength(2);
    expect(listing.every((item: { channel: string }) => item.channel === "FACEBOOK")).toBe(true);
    expect((await (await authorized(mailbox, other)).json()).data).toEqual([]);
    const threads = (await pool.query("SELECT id,external_user_id FROM conversations WHERE branch_id=$1", [branchId])).rows;
    const thread = (sender: string) => `${mailbox}/${threads.find(row => row.external_user_id === sender).id}`;
    expect((await authorized(thread("456"), other)).status).toBe(403);
    const current = (await (await authorized(thread("456"), staff)).json()).data;
    expect(current).toMatchObject({ version: 2, aiEnabled: false, messages: [{ text: "Xin tư vấn Python", delivery: "RECEIVED" }] });
    expect(current.messages).toHaveLength(1);
    const take = { mode: "HUMAN", expectedVersion: 2 };
    const owned = (await (await authorized(`${thread("456")}/mode`, staff, take)).json()).data;
    const expired = (await (await authorized(`${thread("789")}/mode`, staff, take)).json()).data;
    const reply = { expectedVersion: owned.version, clientMessageId: randomUUID(), text: "Xem khóa học tại https://spacex.ap.vn/khoa-hoc" };
    expect((await authorized(`${thread("789")}/messages`, staff, { ...reply, expectedVersion: expired.version })).status).toBe(409);
    const sent = await Promise.all([authorized(`${thread("456")}/messages`, staff, reply), authorized(`${thread("456")}/messages`, staff, reply)]);
    expect(sent.map(response => response.status)).toEqual([201, 201]);
    const [first, second] = await Promise.all(sent.map(response => response.json()));
    expect(first).toEqual(second);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({
      messaging_type: "RESPONSE", recipient: { id: "456" }, message: { text: reply.text },
    });
    const history = (await (await authorized(thread("456"), staff)).json()).data;
    expect(history.messages.map((message: { delivery: string }) => message.delivery)).toEqual(["RECEIVED", "META_ACCEPTED"]);

    send.mockResolvedValueOnce(Response.json({ error: { code: 190 } }, { status: 401 }));
    const rejected = { ...reply, clientMessageId: randomUUID(), text: "Token expired" };
    expect((await authorized(`${thread("456")}/messages`, staff, rejected)).status).toBe(201);
    send.mockRejectedValueOnce(new Error("Connection interrupted"));
    const unknown = { ...reply, clientMessageId: randomUUID(), text: "Connection interrupted" };
    expect((await authorized(`${thread("456")}/messages`, staff, unknown)).status).toBe(201);
    expect((await authorized(`${thread("456")}/messages`, staff, unknown)).status).toBe(201);
    expect(send).toHaveBeenCalledTimes(3);
    const outcomes = (await (await authorized(thread("456"), staff)).json()).data;
    expect(outcomes.messages.slice(-2).map((message: { delivery: string }) => message.delivery)).toEqual(["SEND_FAILED", "SEND_UNKNOWN"]);

    const zaloTime = String(timestamp - 25 * 3600000);
    function fromZalo(time: string, sender = "456", tamper = false) {
      const body = JSON.stringify({ event_name: "user_send_text", app_id: zalo.appId, timestamp: time,
        sender: { id: sender }, recipient: { id: zalo.oaId }, message: { msg_id: "unique.inbound", text: "Xin tư vấn qua Zalo" } });
      const signature = "mac=" + createHash("sha256").update(zalo.appId + body + time + zalo.oaSecret).digest("hex");
      return call(zaloPath, {
        method: "POST", body: tamper ? body.replace("456", "789") : body,
        headers: { "content-type": "application/json", "x-zevent-signature": signature },
      });
    }
    expect((await fromZalo(zaloTime, "456", true)).status).toBe(403);
    const zaloDeliveries = await Promise.all([fromZalo(zaloTime), fromZalo(zaloTime)]);
    expect(zaloDeliveries.map(response => response.status)).toEqual([200, 200]);
    const combined = (await (await authorized(mailbox, staff)).json()).data;
    expect(combined).toHaveLength(3);
    const zaloThread = `${mailbox}/${combined.find((item: { channel: string }) => item.channel === "ZALO").id}`;
    const zaloOwned = (await (await authorized(zaloThread + "/mode", staff, take)).json()).data;
    expect(zaloOwned.messages).toHaveLength(1);
    const zaloReply = { ...reply, expectedVersion: zaloOwned.version };
    const zaloSends = await Promise.all([authorized(zaloThread + "/messages", staff, zaloReply), authorized(zaloThread + "/messages", staff, zaloReply)]);
    expect(zaloSends.map(response => response.status)).toEqual([201, 201]);
    expect(sendZalo).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sendZalo.mock.calls[0][1]!.body as string)).toEqual({ recipient: { user_id: "456" }, message: { text: reply.text } });
    expect(send).toHaveBeenCalledTimes(3);
    const zaloHistory = (await (await authorized(zaloThread, staff)).json()).data;
    expect(zaloHistory.messages.map((message: { delivery: string }) => message.delivery)).toEqual(["RECEIVED", "ZALO_ACCEPTED"]);

    expect((await fromZalo(String(timestamp - 49 * 3600000), "789")).status).toBe(200);
    const { rows: [oldZalo] } = await pool.query("SELECT id FROM conversations WHERE channel='ZALO' AND branch_id=$1 AND external_user_id='789'", [branchId]);
    const oldThread = `${mailbox}/${oldZalo.id}`;
    const oldOwned = (await (await authorized(oldThread + "/mode", staff, take)).json()).data;
    expect((await authorized(oldThread + "/messages", staff, { ...reply, expectedVersion: oldOwned.version })).status).toBe(409);
    expect(sendZalo).toHaveBeenCalledTimes(1);

    const web = (await (await call("/api/v1/chat/session", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent: true }),
    })).json()).data;
    expect((await authorized("/api/v1/chat/messages", web.token, { clientMessageId: randomUUID(), text: "Web chat" })).status).toBe(201);
    const webThread = `${mailbox}/${web.conversationId}`;
    const webOwned = (await (await authorized(webThread + "/mode", staff, take)).json()).data;
    expect(webOwned.channel).toBe("WEB_CHAT");
    expect((await authorized(webThread + "/messages", staff, { ...reply, expectedVersion: webOwned.version })).status).toBe(201);
    const webHistory = (await (await authorized("/api/v1/chat/history", web.token)).json()).data;
    expect(webHistory.messages.map((message: { delivery: string }) => message.delivery)).toEqual(["RECEIVED", "DELIVERED"]);
    expect(send).toHaveBeenCalledTimes(3);
    expect(sendZalo).toHaveBeenCalledTimes(1);

    expect(autoSend).not.toHaveBeenCalled();
    const ask = { text: "Có khóa về AI và cơ sở dữ liệu không?" };
    const autoDeliveries = await Promise.all([inbound("auto.in", timestamp, "987", ask), inbound("auto.in", timestamp, "987", ask)]);
    expect(autoDeliveries.map(response => response.status)).toEqual([200, 200]);
    const { rows: [auto] } = await pool.query("SELECT id FROM conversations WHERE channel='FACEBOOK' AND branch_id=$1 AND external_user_id='987'", [branchId]);
    const autoThread = `${mailbox}/${auto.id}`;
    const autoHistory = async () => (await (await authorized(autoThread, staff)).json()).data;
    await vi.waitFor(async () => {
      const state = await autoHistory();
      expect(state).toMatchObject({ mode: "AI", aiEnabled: true });
      expect(state.messages.map((message: { delivery: string }) => message.delivery)).toEqual(["RECEIVED", "META_ACCEPTED"]);
    });
    expect(autoSend).toHaveBeenCalledTimes(1);
    const outbound = JSON.parse(autoSend.mock.calls[0][1]!.body as string).message.text;
    expect(outbound).toContain(`https://portal.example.test/khoa-hoc/${aiPackage}`);
    expect(outbound).toContain(`https://portal.example.test/khoa-hoc/${sqlPackage}`);
    expect(outbound).toContain("chưa mở đăng ký");
    expect(JSON.parse(catalog.mock.calls[0][1]?.body as string)).toMatchObject({ branchId });

    expect((await inbound("auto.handoff", timestamp, "987", { text: "Tôi muốn hoàn tiền" })).status).toBe(200);
    await vi.waitFor(async () => expect(await autoHistory()).toMatchObject({ mode: "HUMAN", ownerId: null, errorCode: "HANDOFF" }));
    const awaitingStaff = await autoHistory();
    expect((await authorized(autoThread + "/mode", staff, { expectedVersion: awaitingStaff.version, mode: "AI" })).status).toBe(403);
    const taken = await authorized(autoThread + "/mode", staff, { expectedVersion: awaitingStaff.version, mode: "HUMAN" });
    expect(taken.status).toBe(200);
    const takenThread = (await taken.json()).data;
    const resumed = await authorized(autoThread + "/mode", staff, { expectedVersion: takenThread.version, mode: "AI" });
    expect(resumed.status).toBe(200);
    const director = await signAccessToken({ id: randomUUID(), role: "center_director", branchIds: [] }, randomUUID(), auth);
    expect((await call(mailbox + "/audit")).status).toBe(401);
    expect((await authorized(mailbox + "/audit", staff)).status).toBe(403);
    const audit = await authorized(mailbox + "/audit", director);
    expect(audit.status).toBe(200);
    expect((await audit.json()).data.filter((event: { conversationId: string }) => event.conversationId === takenThread.id))
      .toEqual(["mode.AI", "mode.HUMAN"].map(action => expect.objectContaining({ action, actorId: takenThread.ownerId, createdAt: expect.any(String) })));
    let releaseCatalog!: () => void;
    const heldCatalog = new Promise<void>(resolve => { releaseCatalog = resolve; });
    catalog.mockImplementationOnce(async () => { await heldCatalog; return Response.json({ data: publicOffers }); });
    try {
      expect((await inbound("auto.takeover", timestamp, "987", { text: "Cho xin link SQL" })).status).toBe(200);
      await vi.waitFor(() => expect(catalog).toHaveBeenCalledTimes(2));
      const beforeTakeover = await autoHistory();
      expect((await authorized(autoThread + "/mode", staff, { expectedVersion: beforeTakeover.version, mode: "HUMAN" })).status).toBe(200);
    } finally { releaseCatalog(); }
    await vi.waitFor(async () => expect(await autoHistory()).toMatchObject({ mode: "HUMAN", ownerId: expect.any(String) }));
    expect(autoSend).toHaveBeenCalledTimes(1);
  } finally {
    shutdown.abort();
    vi.unstubAllGlobals();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
});

it.skipIf(!databaseUrl)("answers public catalog questions, recovers model failures and respects handoff", async () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const branchId = randomUUID(), packageId = randomUUID();
  const shutdown = new AbortController();
  const nativeFetch = globalThis.fetch;
  const deliveries: { recipient: { id: string }; message: { text: string } }[] = [];
  const questions: string[] = [];
  const catalog = [
    { packageId, courseId: randomUUID(), courseName: "Cơ sở dữ liệu với SQL", packageName: "Cơ bản",
      sellable: true, sessionCount: 5, priceVnd: 900000, reason: "Viết truy vấn SQL" },
  ];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "https://catalog.example.test/internal/catalog/offer-search") {
      const request = JSON.parse(init!.body as string);
      expect(request.branchId).toBe(branchId);
      if (request.budget) expect(request.budget).toEqual({ ceiling: 1_000_000, exclusive: true });
      return Response.json({ data: request.budget || /SQL/i.test(request.query) ? catalog : [] });
    }
    if (url === "https://openrouter.ai/api/v1/chat/completions") {
      const input = JSON.parse(init!.body as string);
      const user = JSON.parse(input.messages[1].content);
      expect(Object.keys(user)).toEqual(["question"]);
      questions.push(user.question);
      if (user.question === "quota") return new Response(null, { status: 429 });
      const decision = { action: "reply", text: "Chào bạn! Bạn muốn học gì?" };
      return Response.json({ choices: [{ message: { tool_calls: [{ function: { name: "advise_learner", arguments: JSON.stringify(decision) } }] } }] });
    }
    if (url === `https://graph.facebook.com/${messenger.graphVersion}/${messenger.pageId}/messages`) {
      const body = JSON.parse(init!.body as string);
      deliveries.push(body);
      return Response.json({ message_id: randomUUID(), recipient_id: body.recipient.id });
    }
    throw new Error("Unexpected external request");
  });
  const server = createConversationApp(pool, { secret: randomUUID(), issuer: "test", audience: "test", identityUrl: "https://identity.example.test" }, {
    branchId, bridgeUrl: "", sourceClientId: "", sourceClientSecret: "", messenger,
    messengerAutoReply: { openRouterKey: "test-key", catalogUrl: "https://catalog.example.test", portalOrigin: "https://portal.example.test", signal: shutdown.signal },
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test listener");
    const callback = `http://127.0.0.1:${address.port}${messengerPath}`;
    async function inbound(sender: string, mid: string, text: string, timestamp = Date.now()) {
      const body = JSON.stringify({ object: "page", entry: [{ id: messenger.pageId, messaging: [{ sender: { id: sender },
        recipient: { id: messenger.pageId }, timestamp, message: { mid, text } }] }] });
      const r = await nativeFetch(callback, { method: "POST", body,
        headers: { "Content-Type": "application/json", "x-hub-signature-256": "sha256=" + createHmac("sha256", messenger.appSecret).update(body).digest("hex") } });
      expect(r.status).toBe(200);
    }
    const status = async (sender: string) => (await pool.query("SELECT mode,error_code FROM conversations WHERE branch_id=$1 AND external_user_id=$2", [branchId, sender])).rows[0];
    const budgetQuestion = "mình muốn học về mảng data dữ liệu bên mình có khóa học nào dưới 1tr không";
    await Promise.all([inbound("111", "one", "hi user@example.org"), inbound("222", "two", budgetQuestion), inbound("222", "two", budgetQuestion)]);
    await vi.waitFor(() => expect(deliveries).toHaveLength(2), { timeout: 5000 });
    expect(deliveries.find(d => d.recipient.id === "111")?.message.text).toMatch(/^Chào bạn!/);
    const courseReply = deliveries.find(d => d.recipient.id === "222")?.message.text;
    expect(courseReply).toContain(`https://portal.example.test/khoa-hoc/${packageId}`);
    expect(courseReply).toContain("900.000");
    expect(courseReply).not.toContain("1.000.000");
    expect(courseReply).not.toContain("4.500.000");
    expect(questions).toEqual(["hi [email]"]);

    // A returning unassigned customer gets a reply only when they send a new message.
    await pool.query("UPDATE conversations SET mode='HUMAN',error_code='MODEL_ERROR' WHERE external_user_id='111' AND branch_id=$1", [branchId]);
    await inbound("111", "three", "Bên mình có khóa học về SQL không?");
    await vi.waitFor(() => expect(deliveries).toHaveLength(3), { timeout: 5000 });
    expect(deliveries.at(-1)).toMatchObject({ recipient: { id: "111" }, message: { text: expect.stringContaining("Cơ sở dữ liệu với SQL") } });
    expect(await status("111")).toMatchObject({ mode: "AI", error_code: null });
    await inbound("222", "four", "quota");
    await vi.waitFor(() => expect(deliveries).toHaveLength(4), { timeout: 5000 });
    expect(deliveries.at(-1)).toMatchObject({ recipient: { id: "222" }, message: { text: expect.stringContaining("tên khóa hoặc kỹ năng") } });
    expect(await status("222")).toMatchObject({ mode: "AI", error_code: null });
    await inbound("222", "five", "Cho mình gặp tư vấn viên");
    await vi.waitFor(() => expect(deliveries).toHaveLength(5), { timeout: 5000 });
    expect(await status("222")).toMatchObject({ mode: "HUMAN", error_code: "HANDOFF" });
    await inbound("222", "six", "Học SQL");
    expect(await status("222")).toMatchObject({ mode: "HUMAN", error_code: "HANDOFF" });
    await inbound("333", "expired", "old message", Date.now() - 25 * 3600000);
    await vi.waitFor(async () => expect(await status("333")).toMatchObject({ mode: "HUMAN", error_code: "CHANNEL_WINDOW_CLOSED" }), { timeout: 5000 });
    expect(questions).toEqual(["hi [email]", "quota"]);
    expect(deliveries).toHaveLength(5);
    expect(deliveries.at(-1)).toMatchObject({ recipient: { id: "222" }, message: { text: expect.stringContaining("tư vấn viên") } });
  } finally {
    shutdown.abort();
    vi.unstubAllGlobals();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
  }
}, 15000);

it.skipIf(!databaseUrl)("serves another web session and honors immediate handoff while an older reply is pending", async () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const shutdown = new AbortController();
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  const reply = vi.fn(async (turns: { text: string }[]) => {
    if (turns[0].text === "slow") await slow;
    return { text: "response " + turns[0].text, sources: [] };
  });
  const server = createConversationApp(pool, {
    secret: randomUUID(), issuer: "test", audience: "test", identityUrl: "http://localhost",
  }, {
    branchId: randomUUID(), bridgeUrl: "", sourceClientId: "", sourceClientSecret: "",
    localAI: { model: "local-test", reply, signal: shutdown.signal },
  }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("missing listener");
    const request = async (path: string, token = "", body?: object) => {
      const res = await fetch("http://127.0.0.1:" + address.port + "/api/v1/chat/" + path, {
        method: body ? "POST" : "GET",
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.ok).toBe(true);
      return (await res.json()).data;
    };
    const send = (token: string, text: string) => request("messages", token, { text, clientMessageId: randomUUID() });
    const a = await request("session", "", { consent: true });
    const b = await request("session", "", { consent: true });
    await send(a.token, "slow");
    await vi.waitFor(() => expect(reply).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await send(b.token, "fast");
    await vi.waitFor(async () => expect((await request("history", b.token)).messages[1]?.text).toBe("response fast"), { timeout: 3000 });
    await send(a.token, "Em muốn gặp tư vấn viên");
    expect((await request("history", a.token)).mode).toBe("HUMAN");
    release();
    await send(b.token, "more");
    await vi.waitFor(async () => expect((await request("history", b.token)).messages).toHaveLength(4), { timeout: 3000 });
    const history = await request("history", a.token);
    expect(history.messages).toHaveLength(2);
    expect(JSON.stringify(history)).not.toContain("fast");
    expect(reply).toHaveBeenCalledTimes(3);
    for (const user of [a,b]) await request("revoke", user.token, {});
  } finally {
    release();
    shutdown.abort();
    server.close();
    await pool.end();
  }
}, 12000);
