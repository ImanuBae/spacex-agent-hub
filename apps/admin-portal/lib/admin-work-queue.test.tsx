import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const authState = { role: "center_director" as string | undefined };
vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => ({ user: authState.role ? { id: "u1", name: "Test", role: authState.role } : null }),
}));

import AdminWorkQueue, {
  AdminWorkQueueView,
  mapClassChangeItems,
  mapConversationItems,
  mapIncidentItems,
  mapPaymentReviewItems,
} from "../app/dashboard/overview/AdminWorkQueue";

afterEach(() => {
  vi.unstubAllGlobals();
  authState.role = "center_director";
});

describe("AdminWorkQueue (Stitch V5 action queue)", () => {
  it("maps only actionable rows from existing endpoints with safe links", () => {
    const reviews = mapPaymentReviewItems([
      {
        id: "r1", branchId: null, status: "OPEN", reason: "UNALLOCATED_REFERENCE",
        deadlineAt: "2026-12-26T10:00:00Z", reference: "REF-1", decision: null,
      },
      {
        id: "r2", branchId: "b1", status: "EXTENDED", reason: "UNDERPAID",
        deadlineAt: "2026-12-26T10:00:00Z", decision: null,
      },
    ]);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].href).toBe("/dashboard/reconciliation?review=r1");
    expect(reviews[0].priorityTone).toBe("err");

    const convs = mapConversationItems([
      { id: "conv-12345678", mode: "HUMAN", version: 1, messages: [] },
      { id: "conv-assigned", mode: "HUMAN", version: 1, ownerId: "staff-1", messages: [] },
      { id: "conv-ai", mode: "AI", version: 1, messages: [] },
    ]);
    expect(convs).toHaveLength(1);
    expect(convs[0].href).toBe("/dashboard/mailbox");

    const changes = mapClassChangeItems([
      {
        id: "ch1", classId: "cls-12345678", kind: "RESCHEDULE", status: "REQUESTED", version: 1,
        payload: { reason: "Đổi sang thứ 7" }, impact: { holds: [], enrollments: [] },
      },
      {
        id: "ch2", classId: "cls-2", kind: "CANCEL", status: "APPROVED", version: 2,
        payload: { reason: "Đã duyệt" }, impact: { holds: [], enrollments: [] },
      },
    ]);
    expect(changes).toHaveLength(1);
    expect(changes[0].href).toBe("/dashboard/class-changes");

    const incidents = mapIncidentItems([
      {
        jobId: "job-1", workflowId: "WF-02", workflowVersion: 1, status: "DEAD",
        failedAt: "2026-12-25T05:00:00Z", failedStep: "draft", failedAttempt: 3, errorCode: "TIMEOUT",
      },
      {
        jobId: "job-2", workflowId: "WF-02", workflowVersion: 1, status: "DONE",
        failedAt: "2026-12-25T05:00:00Z", failedStep: "draft", failedAttempt: 1, errorCode: "NONE",
      },
    ]);
    expect(incidents).toHaveLength(1);
    expect(incidents[0].href).toBe("/dashboard/operations?incident=job-1");
  });

  it("renders scope label, loading, empty, and partial-failure retry states", () => {
    const loadingHtml = renderToStaticMarkup(
      <AdminWorkQueueView role="center_director" items={[]} loading={true} failedSources={[]} onRetry={() => undefined} />,
    );
    expect(loadingHtml).toContain("Toàn trung tâm");
    expect(loadingHtml).toContain("Đang tải hàng chờ công việc");

    const emptyHtml = renderToStaticMarkup(
      <AdminWorkQueueView role="branch_director" items={[]} loading={false} failedSources={[]} onRetry={() => undefined} />,
    );
    expect(emptyHtml).toContain("Chi nhánh được cấp");
    expect(emptyHtml).toContain("Không có việc tồn đọng trong phạm vi hiện tại.");

    const partialHtml = renderToStaticMarkup(
      <AdminWorkQueueView
        role="branch_director"
        items={[{
          id: "conv:1", priorityLabel: "◆ Cao", priorityTone: "warn", statusLabel: "Chờ tiếp nhận (HUMAN)",
          sourceLabel: "Hộp thư tuyển sinh", title: "Hội thoại Web Chat · 1234", reason: "Chờ nhân sự.",
          href: "/dashboard/mailbox", ctaLabel: "Mở hộp thư →",
        }]}
        loading={false}
        failedSources={["Đối soát thanh toán"]}
        onRetry={() => undefined}
      />,
    );
    expect(partialHtml).toContain("Đối soát thanh toán");
    expect(partialHtml).toContain("Hội thoại Web Chat · 1234");
    expect(partialHtml).toContain("Thử lại");
  });

  it("does not render for non-director roles", () => {
    for (const role of ["teacher", "accountant", "admissions", "student", undefined]) {
      authState.role = role;
      expect(renderToStaticMarkup(<AdminWorkQueue />)).toBe("");
    }
  });
});
