import Link from "next/link";
import type { ChatMessage } from "../../lib/services/conversations";

const deliveryLabels: Record<string, string> = {
  CANCELLED: "Đã hủy",
  QUEUED: "Chờ nhận",
  META_ACCEPTED: "Meta đã chấp nhận",
  ZALO_ACCEPTED: "Zalo đã chấp nhận",
  SEND_FAILED: "Gửi thất bại",
  SEND_UNKNOWN: "Chưa rõ kết quả gửi",
};
const courseLinkClass =
  "chat-course-link mt-2 flex min-h-11 w-fit max-w-full items-center px-3.5 py-2 text-sm font-semibold";

export function Messages({ messages, suggest }: { messages: ChatMessage[]; suggest?: (text: string) => void }) {
  return (
    <ol aria-label="Lịch sử hội thoại" className="space-y-5 overflow-y-auto break-words py-5">
      {messages.map((m) => {
        const offers = m.sources
          .flatMap((source) => source.offers ?? [])
          .map((offer) => ({ ...offer, href: "/khoa-hoc/" + offer.packageId }));
        const text = suggest && m.sender === "AI" && offers.some((offer) => offer.title)
          ? m.text.split("\n\n").filter((block) => !/^\d+\. /.test(block)).join("\n\n")
          : m.text;
        const visibleText = m.sender === "AI" && offers.length
          ? text.split("\n").filter((line) => {
              const path = line.trim().replace(/^https?:\/\/[^/\s]+/i, "").replace(/\/$/, "");
              return !offers.some((offer) => offer.href === path);
            }).join("\n").trim()
          : text;

        return (
          <li key={m.id} data-sender={m.sender} className="border-b border-slate-100 pb-4">
            <p className="mb-1 text-sm font-semibold">
              {({ GUEST: "Khách", STAFF: "Tư vấn viên", AI: "Trợ lý AI", SYSTEM: "Hệ thống" } as Record<string, string>)[
                m.sender
              ] ?? m.sender}
              <span className="ml-3 font-normal text-slate-500">
                {new Date(m.createdAt).toLocaleTimeString("vi-VN")} · {deliveryLabels[m.delivery] ?? "Đã nhận"}
              </span>
            </p>
            {visibleText && <p className="whitespace-pre-wrap">{visibleText}</p>}
            {offers.map((offer) =>
              offer.title && suggest ? (
                <details className="advisor-choice" key={offer.packageId}>
                  <summary>
                    {offer.step && "Chặng " + offer.step + " · "}
                    {offer.title}
                  </summary>
                  <p>
                    {[offer.level, offer.meta ?? (offer.price && offer.price.toLocaleString("vi-VN") + " ₫")]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p>{offer.reason}</p>
                  <Link href={offer.href + "?from=advisor"} className={courseLinkClass}>Xem chi tiết</Link>
                  <div className="advisor-choices">
                    <button type="button" onClick={() => suggest("So sánh " + offer.title + " và ")}>
                      So sánh
                    </button>
                    <button type="button" onClick={() => suggest("Cho mình lộ trình nhẹ hơn")}>
                      Điều chỉnh lộ trình
                    </button>
                  </div>
                </details>
              ) : (
                <Link key={offer.packageId} className={courseLinkClass} href={offer.href + "?from=advisor"}>
                  {offer.name}
                </Link>
              ),
            )}
            {m.sources.map((s, i) => (
              <p key={i} className="mt-1 text-xs text-slate-600">
                Nguồn: {s.api} · đọc lúc {new Date(s.readAt).toLocaleTimeString("vi-VN")}
              </p>
            ))}
          </li>
        );
      })}
    </ol>
  );
}
