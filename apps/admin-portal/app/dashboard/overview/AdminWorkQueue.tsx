"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, dateTime } from "../../../lib/services/classes";
import { conversations, type Conversation } from "../../../lib/services/conversations";
import { kinds, states, type ClassChange } from "../../../lib/services/adjustments";
import { useAuth, type SessionUser } from "../../../src/context/AuthContext";
import "./admin-work-queue.css";

type PaymentReview = {
  id: string;
  branchId: string | null;
  status: string;
  reason: string;
  deadlineAt: string;
  reference?: string;
  decision: { decision: string; reason: string } | null;
};

type Incident = {
  jobId: string;
  workflowId: string;
  workflowVersion: number;
  status: string;
  failedAt: string;
  failedStep: string;
  failedAttempt: number;
  errorCode: string;
};

type QueueConversation = Conversation & { updatedAt?: string };

export type WorkQueueItem = {
  id: string;
  priorityLabel: string;
  priorityTone: "err" | "warn" | "info";
  statusLabel: string;
  sourceLabel: string;
  title: string;
  reason: string;
  updatedLabel?: string;
  href: string;
  ctaLabel: string;
};

const reviewReasons: Record<string, string> = {
  UNDERPAID: "Chuyển thiếu",
  OVERPAID: "Chuyển thừa",
  UNALLOCATED_REFERENCE: "Sai mã hoặc chưa gán đơn",
  MULTIPLE_TRANSACTIONS: "Nhiều giao dịch",
  AFTER_CANCEL: "Tiền về sau khi hủy",
  NO_SEAT: "Không còn chỗ",
};

const channelLabels: Record<string, string> = {
  FACEBOOK: "Messenger",
  ZALO: "Zalo",
  WEB_CHAT: "Web Chat",
};

function safeTime(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return dateTime(value);
}

export function mapPaymentReviewItems(rows: PaymentReview[]): WorkQueueItem[] {
  return rows
    .filter(r => !!r.decision || ["OPEN", "ESCALATED"].includes(r.status))
    .slice(0, 5)
    .map(r => {
      const pendingApprove = !!r.decision;
      return {
        id: `review:${r.id}`,
        priorityLabel: r.status === "ESCALATED" || r.branchId === null ? "▲ Khẩn" : pendingApprove ? "◆ Cao" : "● Cần xử lý",
        priorityTone: r.status === "ESCALATED" || r.branchId === null ? "err" : pendingApprove ? "warn" : "info",
        statusLabel: pendingApprove ? "Chờ duyệt đối soát (B2)" : r.status === "ESCALATED" ? "Quá hạn xử lý" : "Cần kiểm tra",
        sourceLabel: "Đối soát thanh toán",
        title: `${reviewReasons[r.reason] ?? r.reason} · ${r.reference ?? "Chưa có mã giao dịch"}`,
        reason: r.branchId === null
          ? "Chưa gán chi nhánh; thuộc phạm vi Giám đốc trung tâm kiểm tra tại đối soát."
          : pendingApprove
            ? "Đã có đề xuất của kế toán; mở chi tiết để kiểm tra quyền và điều kiện phê duyệt."
            : "Cần kế toán rà soát chứng từ; giám đốc có thể xem trong mục đối soát.",
        updatedLabel: safeTime(r.deadlineAt) ? `Hạn: ${safeTime(r.deadlineAt)}` : undefined,
        href: `/dashboard/reconciliation?review=${encodeURIComponent(r.id)}`,
        ctaLabel: "Mở đối soát →",
      };
    });
}

export function mapConversationItems(rows: QueueConversation[]): WorkQueueItem[] {
  return rows
    .filter(c => c.mode === "HUMAN" && !c.ownerId)
    .slice(0, 5)
    .map(c => ({
      id: `conv:${c.id}`,
      priorityLabel: "◆ Cao",
      priorityTone: "warn",
      statusLabel: "Chờ tiếp nhận (HUMAN)",
      sourceLabel: "Hộp thư tuyển sinh",
      title: `Hội thoại ${channelLabels[c.channel ?? "WEB_CHAT"] ?? "Khách"} · ${c.id.slice(0, 8)}`,
      reason: c.errorCode
        ? `Hệ thống đã chuyển tư vấn viên (${c.errorCode}). Mở hộp thư để tiếp nhận trước khi gửi phản hồi.`
        : "Khách đang chờ nhân sự tiếp nhận trong hộp thư tuyển sinh.",
      updatedLabel: safeTime(c.updatedAt) ? `Cập nhật: ${safeTime(c.updatedAt)}` : undefined,
      href: "/dashboard/mailbox",
      ctaLabel: "Mở hộp thư →",
    }));
}

export function mapClassChangeItems(rows: ClassChange[]): WorkQueueItem[] {
  return rows
    .filter(r => r.status === "REQUESTED")
    .slice(0, 5)
    .map(r => ({
      id: `change:${r.id}`,
      priorityLabel: "● Trung bình",
      priorityTone: "info",
      statusLabel: states[r.status] ?? r.status,
      sourceLabel: "Đổi lịch & hủy lớp",
      title: `${kinds[r.kind] ?? r.kind} · Lớp ${r.classId.slice(0, 8)}`,
      reason: r.payload?.reason || "Đề nghị thay đổi lớp đang chờ quyết định từ giám đốc.",
      updatedLabel: safeTime(r.deadlineAt) ? `Hạn: ${safeTime(r.deadlineAt)}` : undefined,
      href: "/dashboard/class-changes",
      ctaLabel: "Xem đề nghị →",
    }));
}

export function mapIncidentItems(rows: Incident[]): WorkQueueItem[] {
  return rows
    .filter(r => r.status === "DEAD")
    .slice(0, 5)
    .map(r => ({
      id: `incident:${r.jobId}`,
      priorityLabel: "▲ Khẩn",
      priorityTone: "err",
      statusLabel: "Sự cố workflow (DEAD)",
      sourceLabel: "Vận hành tự động",
      title: `${r.workflowId} · ${r.failedStep} (${r.errorCode})`,
      reason: `Lỗi lần ${r.failedAttempt}. Chỉ Giám đốc trung tâm có quyền kiểm tra và xếp lịch replay tại mục Vận hành.`,
      updatedLabel: safeTime(r.failedAt) ? `Xảy ra: ${safeTime(r.failedAt)}` : undefined,
      href: `/dashboard/operations?incident=${encodeURIComponent(r.jobId)}`,
      ctaLabel: "Mở sự cố →",
    }));
}

// Read-only Stitch V5 screens 24–25 action queue; links strictly to existing role-gated workflows.
export function AdminWorkQueueView({
  role,
  items,
  loading,
  failedSources,
  onRetry,
}: {
  role: "center_director" | "branch_director";
  items: WorkQueueItem[];
  loading: boolean;
  failedSources: string[];
  onRetry: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scopeLabel = role === "center_director"
    ? "Giám đốc trung tâm · Toàn trung tâm"
    : "Giám đốc chi nhánh · Chi nhánh được cấp";
  const countLabel = loading && !items.length ? "…" : String(items.length);

  return (
    <section
      className="ops-panel v5-queue-panel"
      data-testid="admin-work-queue"
      aria-labelledby="v5-queue-heading"
      aria-busy={loading}
    >
      <div className="v5-queue-head">
        <div>
          <h2 id="v5-queue-heading">
            Hàng chờ việc cần xử lý · Xem trước (<span className="v5-tabular">{countLabel}</span>)
          </h2>
          <p className="muted">Ưu tiên công việc theo đúng vai trò và phạm vi. Xem trước tối đa 5 mục mỗi nguồn; mở phân hệ để xem toàn bộ.</p>
        </div>
        <div className="v5-queue-head-actions">
          <span className="v5-queue-badge is-info">{scopeLabel}</span>
          <button type="button" onClick={onRetry} disabled={loading}>Làm mới hàng chờ</button>
        </div>
      </div>

      {failedSources.length > 0 && (
        <div className="v5-queue-alert is-warn" role="alert">
          <span>
            Chưa tải được một phần hàng chờ: <strong>{failedSources.join(", ")}</strong>.
          </span>
          <button type="button" onClick={onRetry} disabled={loading}>Thử lại</button>
        </div>
      )}

      {loading && !items.length ? (
        <p role="status" className="v5-queue-state">Đang tải hàng chờ công việc…</p>
      ) : !items.length ? (
        <p role="status" className="v5-queue-state">
          {failedSources.length > 0
            ? "Chưa có dữ liệu xem trước khả dụng do lỗi kết nối một số phân hệ."
            : "Chưa thấy công việc cần xử lý trong phần xem trước."}
        </p>
      ) : (
        <div className="v5-queue-list">
          {items.map(item => {
            const open = expandedId === item.id;
            return (
              <article
                key={item.id}
                className={"v5-queue-card" + (open ? " is-open" : "")}
                data-testid="admin-queue-row"
              >
                <button
                  type="button"
                  className="v5-queue-trigger"
                  aria-expanded={open}
                  onClick={() => setExpandedId(open ? null : item.id)}
                >
                  <div className="v5-queue-main">
                    <div className="v5-queue-meta">
                      <span className={`v5-queue-badge is-${item.priorityTone}`}>{item.priorityLabel}</span>
                      <span className="v5-queue-badge is-neutral">{item.statusLabel}</span>
                      <span className="v5-queue-source">{item.sourceLabel}</span>
                    </div>
                    <strong className="v5-queue-title">{item.title}</strong>
                    <span className="v5-queue-reason">{item.reason}</span>
                    {item.updatedLabel && <span className="v5-queue-time v5-tabular">{item.updatedLabel}</span>}
                  </div>
                  <span className="v5-queue-toggle">{open ? "Thu gọn ▴" : "Mở chi tiết ▾"}</span>
                </button>
                {open && (
                  <div className="v5-queue-detail">
                    <p className="muted">
                      Phạm vi: {scopeLabel} · Nguồn: {item.sourceLabel}
                    </p>
                    <p>{item.reason}</p>
                    <div className="v5-queue-actions">
                      <Link className="ops-link v5-queue-cta" href={item.href}>
                        {item.ctaLabel}
                      </Link>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function workQueueScopeKey(user: SessionUser | null) {
  if (!user?.active || (user.role !== "center_director" && user.role !== "branch_director")) return null;
  return JSON.stringify([user.id, user.role, [...user.branchIds].sort()]);
}
export default function AdminWorkQueue() {
  const { user } = useAuth();
  const role = user?.role;
  const scopeKey = workQueueScopeKey(user);
  const eligible = scopeKey !== null;
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    items: WorkQueueItem[];
    failedSources: string[];
  }>();
  const requestKey = `${scopeKey ?? "none"}/${revision}`;

  useEffect(() => {
    if (!eligible || !role) return;
    let active = true;
    const isCenter = role === "center_director";
    const tasks = [
      {
        name: "Đối soát thanh toán",
        run: () => api<PaymentReview[]>("payment-reviews?pageSize=5&page=1").then(r => mapPaymentReviewItems(r.data)),
      },
      {
        name: "Hộp thư tuyển sinh",
        run: () => conversations.list().then(rows => mapConversationItems(rows)),
      },
      {
        name: "Đổi lịch & hủy lớp",
        run: () => api<ClassChange[]>("class-changes").then(r => mapClassChangeItems(r.data)),
      },
      ...(isCenter
        ? [{
            name: "Sự cố vận hành",
            run: () => api<Incident[]>("automation/incidents?pageSize=5&page=1").then(r => mapIncidentItems(r.data)),
          }]
        : []),
    ];

    void Promise.allSettled(tasks.map(t => t.run())).then(results => {
      if (!active) return;
      const items: WorkQueueItem[] = [];
      const failedSources: string[] = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") items.push(...result.value);
        else failedSources.push(tasks[index].name);
      });
      const rank = { err: 0, warn: 1, info: 2 };
      items.sort((a, b) => rank[a.priorityTone] - rank[b.priorityTone]);
      setLoaded({ key: requestKey, items, failedSources });
    });

    return () => { active = false; };
  }, [eligible, role, requestKey]);

  if (!eligible || (role !== "center_director" && role !== "branch_director")) return null;
  const current = loaded?.key === requestKey ? loaded : undefined;
  return (
    <AdminWorkQueueView
      key={requestKey}
      role={role}
      items={current?.items ?? []}
      loading={!current}
      failedSources={current?.failedSources ?? []}
      onRetry={() => setRevision(v => v + 1)}
    />
  );
}
