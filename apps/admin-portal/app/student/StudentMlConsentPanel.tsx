"use client";

import { useCallback, useEffect, useState } from "react";
import { StudentPanel } from "./StudentUI";

type ConsentPolicy = {
  modelKey: "knowledge-tracing" | "duration-estimator" | "pace-reminder-bandit";
  purpose: "ML_PERSONALIZED_INFERENCE";
  title: string;
  statementVersion: string;
  statementText: string;
  statementSha256: string;
};

type ConsentState = {
  scope: {
    personId: string;
    branchId: string;
    enrollmentId: string;
    classId: string;
    modelKey: ConsentPolicy["modelKey"];
    purpose: "ML_PERSONALIZED_INFERENCE";
  };
  status: "NOT_GRANTED" | "GRANTED" | "REVOKED" | "EXPIRED" | "NOT_YET_VALID";
  allowedNow: boolean;
  scopeSeq: number;
  latestEventId: string | null;
  grantEventId: string | null;
};

type StudentEnrollmentRow = {
  id: string;
  branchId: string;
  learnerId: string;
  snapshot?: { className?: string; packageName?: string };
  currentEntitlement: { classId: string | null; state: string; expiresAt?: string | null };
};

export default function StudentMlConsentPanel() {
  const [policies, setPolicies] = useState<ConsentPolicy[]>([]);
  const [states, setStates] = useState<ConsentState[]>([]);
  const [enrollment, setEnrollment] = useState<StudentEnrollmentRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string>("");
  const [error, setError] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [consentRes, enrollRes] = await Promise.all([
        fetch("/api/v1/student/ml-consents", { cache: "no-store" }),
        fetch("/api/v1/student/enrollments", { cache: "no-store" }),
      ]);
      if (consentRes.ok) {
        const json = (await consentRes.json()) as { data?: { policies?: ConsentPolicy[]; states?: ConsentState[] } };
        setPolicies(json.data?.policies ?? []);
        setStates(json.data?.states ?? []);
      } else {
        setError("Chưa tải được sổ cái quyền đồng ý AI (M5).");
      }
      if (enrollRes.ok) {
        const json = (await enrollRes.json()) as { data?: StudentEnrollmentRow[] };
        const active = (json.data ?? []).find(e => e.currentEntitlement.state === "ACTIVE" && e.currentEntitlement.classId);
        setEnrollment(active ?? null);
      }
    } catch {
      setError("Chưa kết nối được dịch vụ quản trị quyền riêng tư.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial client fetch owns the loading state, as on the other portal screens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const toggleConsent = useCallback(async (policy: ConsentPolicy, current?: ConsentState) => {
    if (!enrollment || !enrollment.currentEntitlement.classId) return;
    setBusyKey(policy.modelKey);
    setError("");
    setMessage("");
    const action = current?.allowedNow ? "REVOKE" : "GRANT";
    const now = Date.now();
    const validFrom = new Date(now - 60_000).toISOString();
    const validUntil = new Date(now + 180 * 86_400_000).toISOString();
    const body = {
      personId: enrollment.learnerId,
      branchId: enrollment.branchId,
      enrollmentId: enrollment.id,
      classId: enrollment.currentEntitlement.classId,
      modelKey: policy.modelKey,
      purpose: policy.purpose,
      action,
      expectedScopeSeq: current?.scopeSeq ?? 0,
      priorEventId: current?.latestEventId ?? null,
      ...(action === "REVOKE" ? { grantEventId: current?.grantEventId ?? current?.latestEventId ?? null } : {}),
      statementVersion: policy.statementVersion,
      statementText: policy.statementText,
      method: "STUDENT_PORTAL" as const,
      validFrom,
      validUntil,
    };
    try {
      const res = await fetch("/api/v1/student/ml-consents", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const fail = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        setError(fail?.error?.message ?? "Không thể cập nhật quyền đồng ý ML lúc này.");
        return;
      }
      setMessage(action === "GRANT" ? `Đã ghi nhận đồng ý cho ${policy.title}.` : `Đã thu hồi quyền cho ${policy.title}; hệ thống sẽ dùng quy tắc cũ.`);
      await load();
    } catch {
      setError("Lỗi kết nối khi lưu lựa chọn quyền đồng ý.");
    } finally {
      setBusyKey(null);
    }
  }, [enrollment, load]);

  return (
    <div id="student-ml-consent">
      <StudentPanel title="Quyền đồng ý AI học tập (M5)">
        <p className="sp-muted">
          Bạn chủ động chọn cho phép hoặc thu hồi từng mô hình AI học tập cá nhân hóa. Hệ thống không tự cấp quyền; khi chưa đồng ý hoặc thu hồi, mỗi mô hình tự động dùng quy tắc cũ.
        </p>
        {loading && <p className="sp-muted" role="status">Đang tải trạng thái quyền đồng ý…</p>}
        {error && <p role="alert" className="sp-muted">{error}</p>}
        {message && <p role="status">{message}</p>}
        {!loading && !enrollment && (
          <p className="sp-muted">Bạn cần có lớp học đang hoạt động để cấp quyền cá nhân hóa AI theo phạm vi lớp.</p>
        )}
        {!loading && policies.map(policy => {
          const state = enrollment
            ? states.find(s =>
                s.scope.modelKey === policy.modelKey &&
                s.scope.purpose === policy.purpose &&
                s.scope.enrollmentId === enrollment.id &&
                s.scope.classId === enrollment.currentEntitlement.classId,
              )
            : undefined;
          const granted = state?.allowedNow === true;
          return (
            <div className="sp-setting" key={policy.modelKey}>
              <div>
                <h3>{policy.title}</h3>
                <p>{policy.statementText}</p>
                <small className="sp-muted">
                  Trạng thái: {granted ? "Đã đồng ý (đang hiệu lực)" : state?.status === "REVOKED" ? "Đã thu hồi (dùng quy tắc cũ)" : "Chưa đồng ý (dùng quy tắc cũ)"} · Phiên bản {policy.statementVersion}
                </small>
              </div>
              <button
                type="button"
                className={`sp-button${granted ? "" : " sp-primary"}`}
                disabled={!enrollment || busyKey === policy.modelKey}
                onClick={() => void toggleConsent(policy, state)}
              >
                {busyKey === policy.modelKey ? "Đang lưu…" : granted ? "Thu hồi" : "Đồng ý"}
              </button>
            </div>
          );
        })}
      </StudentPanel>
    </div>
  );
}
