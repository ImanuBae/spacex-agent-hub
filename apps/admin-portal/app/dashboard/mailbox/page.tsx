"use client";
import { useEffect, useState } from "react";
import { ApiError } from "../../../lib/request";
import { conversations, type Conversation } from "../../../lib/services/conversations";
import { useAuth } from "../../../src/context/AuthContext";
import { Messages } from "../../chat/Messages";
const channelLabels = { FACEBOOK: "Messenger", ZALO: "Zalo", WEB_CHAT: "Khách" };
const chatLabel = (chat: Conversation) => `${channelLabels[chat.channel ?? "WEB_CHAT"]} · ${chat.id.slice(0,8)}`;
const automaticStatus = (chat: Conversation) => chat.channel === "FACEBOOK" ? "Tự động tư vấn" : "AI hỗ trợ";
export default function MailboxPage() {
  const { user } = useAuth();
  const [owner, setOwner] = useState<{ id: string; name?: string }>();
  const [items,setItems] = useState<Conversation[]>([]), [chat,setChat] = useState<Conversation | null>(null), [error,setError] = useState(""), [text,setText] = useState(""), [busy,setBusy] = useState(false);
  const [pending, setPending] = useState<Record<string, { id: string; text: string } | undefined>>({});
  useEffect(() => { let active = true;
    const poll = () => conversations.list().then(v => { if (active) setItems(v); }).catch(e => { if (active) setError(e.message); });
    void poll(); const t = setInterval(() => void poll(), 3000); return () => { active = false; clearInterval(t); };
  }, []);
  const selectedId = chat?.id;
  useEffect(() => { if (!selectedId || busy) return; let active = true;
    const poll = () => conversations.get(selectedId).then(v => { if (active) setChat(v); }).catch(e => {
      if (!active) return;
      if (e instanceof ApiError && [401, 403].includes(e.status)) { setPending(current => ({ ...current, [selectedId]: undefined })); setChat(null); setText(""); }
      setError(e.message);
    });
    const t = setInterval(() => void poll(), 3000); return () => { active = false; clearInterval(t); };
  }, [selectedId, busy]);
  const ownerId = chat?.ownerId, branchId = chat?.branchId;
  useEffect(() => {
    if (!ownerId || !branchId || !user || ownerId === user.id) return;
    let active = true;
    void conversations.ownerName(ownerId, branchId, user.role === "center_director")
      .then(name => { if (active) setOwner({ id: ownerId, name }); })
      .catch(() => { if (active) setOwner({ id: ownerId }); });
    return () => { active = false; };
  }, [ownerId, branchId, user]);
  const ownerName = ownerId === user?.id ? user?.name : owner?.id === ownerId ? owner?.name : undefined;
  async function mode(value: "AI" | "HUMAN") { if (!chat) return; setBusy(true);
    try { setChat(await conversations.mode(chat,value)); setItems(await conversations.list()); setError(""); }
    catch(e) { setError(`${(e as Error).message} Hãy tải lại hội thoại trước khi thao tác tiếp.`); } finally { setBusy(false); }
  }
  async function send(e: React.FormEvent) { e.preventDefault(); if (!chat || busy || !text.trim()) return; setBusy(true);
    const message = pending[chat.id] ?? { id: crypto.randomUUID(), text: text.trim() };
    setPending(current => ({ ...current, [chat.id]: message }));
    try { await conversations.send(chat,message.id,message.text); setPending(current => ({ ...current, [chat.id]: undefined })); setText(""); setChat(await conversations.get(chat.id)); setError(""); }
    catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section data-ui className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 sm:p-6">
    <h1 className="text-2xl font-semibold">Hộp thư tư vấn</h1><p className="mt-2 text-sm text-slate-600">Tiếp quản hội thoại để tự trả lời khách.</p>
    {error && <p role="alert" className="my-3 text-sm text-red-700">{error}</p>}
    <div className="mt-5 grid gap-6 md:grid-cols-[minmax(220px,306px)_minmax(0,1fr)]">
      <aside className={`${chat ? "hidden md:block" : ""} border-r border-slate-100 pr-4`} aria-label="Hội thoại">
        <p className="mb-3 text-sm">{items.length} hội thoại trong phạm vi của bạn</p>
        {!items.length && <p className="text-sm text-slate-600">Chưa có hội thoại.</p>}
        {items.map(c => <button key={c.id} disabled={busy} onClick={() => void conversations.get(c.id).then(v => { setChat(v); setError(""); setText(pending[c.id]?.text ?? ""); }).catch(e => setError(e.message))} className={`block w-full rounded-lg px-3 py-4 text-left ${chat?.id === c.id ? "bg-slate-100" : ""}`}><span className="text-sm font-semibold">{chatLabel(c)}</span><span className="mt-1 block text-sm text-slate-600">{c.mode === "AI" ? automaticStatus(c) : c.ownerId ? "Đã tiếp quản" : "Chờ tư vấn viên"}</span></button>)}
      </aside>
      <div className="min-w-0">{!chat ? <p className="py-6 text-slate-600">Chọn hội thoại để xem lịch sử và tiếp quản.</p> : <>
        <button onClick={() => setChat(null)} className="mb-3 text-sm underline md:hidden">Trở lại danh sách</button>
        <div className="flex flex-wrap items-center gap-3"><h2 className="mr-auto font-semibold">{chatLabel(chat)}</h2><button disabled={busy} onClick={() => void mode("HUMAN")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Tiếp quản</button>{chat.aiEnabled !== false && <button disabled={busy || chat.mode === "AI"} onClick={() => void mode("AI")} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{chat.channel === "FACEBOOK" ? "Bật tư vấn tự động" : "Trả lại AI"}</button>}</div>
        <p role="status" className="mt-3 text-sm">{chat.mode === "AI" ? automaticStatus(chat) : chat.ownerId ? `Người xử lý: ${ownerName || "Nhân viên đã tiếp quản"}` : "Chờ tư vấn viên"}</p>
        {chat.errorCode && <p className="mt-2 text-sm text-amber-800">{chat.channel === "FACEBOOK" ? "Đã chuyển cho tư vấn viên." : `AI cần hỗ trợ: ${chat.errorCode}`}</p>}
        <Messages messages={chat.messages}/>
        <form onSubmit={send} className="flex items-end gap-2"><label className="flex-1 text-sm">Trả lời khách<textarea required maxLength={2000} disabled={busy || !chat.ownerId} readOnly={!!pending[chat.id]} value={text} onChange={e => setText(e.target.value)} className="mt-1 block min-h-20 w-full rounded-lg border border-slate-300 p-3"/></label><button disabled={busy || !chat.ownerId || !text.trim()} className="rounded-lg bg-slate-900 px-4 py-3 text-white">Gửi</button></form>
      </>}</div>
    </div>
  </section>;
}
