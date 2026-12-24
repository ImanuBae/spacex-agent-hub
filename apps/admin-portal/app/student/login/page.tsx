"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { studentDestination } from "../../../lib/student-destination";
import { formatStudentLoginError, suggestEmailCorrection } from "../../../lib/student-login-error";
import LoginEntry from "../../landing/LoginEntry";
import { AuthProvider, useAuth } from "../../../src/context/AuthContext";

export default function StudentLogin() {
  return <AuthProvider optional><StudentLoginForm /></AuthProvider>;
}

function StudentLoginForm() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const query = useSearchParams();
  const destination = studentDestination(query.get("next"));
  const signedIn = user?.role === "student" && user.active;
  useEffect(() => {
    if (signedIn) router.replace(destination);
  }, [signedIn, destination, router]);
  const packageId = query.get("package");
  const registration = packageId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(packageId)
    ? `/khoa-hoc/${packageId}#course-registration` : "/student/register";
  const [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const suggestedEmail = suggestEmailCorrection(email);
  const [submitLabel, busyLabel] = expiresAt
    ? ["Xác minh và đăng nhập", "Đang xác minh…"]
    : ["Nhận mã đăng nhập", "Đang yêu cầu mã…"];
  async function submit(event: FormEvent, action: "request" | "verify") {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`/api/student-session/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action === "request" ? { email: email.trim() } : { code }) });
      const body = await response.json();
      if (!response.ok) throw new Error(formatStudentLoginError(action, body.error, email));
      setCode("");
      if (action === "verify") router.replace(destination);
      else setExpiresAt(body.data.expiresAt);
    } catch (e) { setError(e instanceof Error ? e.message : "Lỗi kết nối"); }
    finally { setBusy(false); }
  }
  return (
      <LoginEntry
        heading="Tiếp tục"
        accent="học tập."
        description="Nhận mã đăng nhập qua email để xem khóa học, lịch học và học liệu của bạn."
        title="Đăng nhập học viên"
        checking={loading || signedIn}
        footer="SpaceX Việt Nam · Cổng học viên"
      >
        <form className="entry-form" aria-busy={busy} onSubmit={e => void submit(e, expiresAt ? "verify" : "request")}>
          {expiresAt ? <>
            <p role="status">Kiểm tra hộp thư của bạn. Mã hết hạn lúc {new Date(expiresAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.</p>
            <label htmlFor="student-code">
              Mã xác minh
              <input id="student-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                value={code} onChange={e => setCode(e.target.value)} required disabled={busy} />
            </label>
          </> : <label htmlFor="student-email">
            Email đã xác minh
            <input id="student-email" name="email" type="email" autoComplete="email"
              value={email} onChange={e => setEmail(e.target.value)} required disabled={busy} />
          </label>}
          {!expiresAt && suggestedEmail && (
            <p className="entry-help">
              Có phải bạn định nhập{" "}
              <button type="button" className="entry-resend" disabled={busy}
                onClick={() => { setEmail(suggestedEmail); setError(""); }}>
                {suggestedEmail}
              </button>?
            </p>
          )}
          {error && <p role="alert" className="entry-error">{error}</p>}
          <button type="submit" className="entry-submit relay-button relay-primary" disabled={busy}>
            {busy ? busyLabel : submitLabel}
            <span aria-hidden="true">↗</span>
          </button>
          {expiresAt && <button className="entry-resend" type="button" disabled={busy}
            onClick={() => { setExpiresAt(""); setCode(""); setError(""); }}>Yêu cầu mã mới</button>}
        </form>
        {destination.startsWith("/student/hoc-lieu/OER-") && <p className="entry-help">Chưa được cấp quyền học liệu? <Link href="/lien-he">Liên hệ tư vấn</Link></p>}
        <p className="entry-help"><Link href={registration} scroll={registration === "/student/register"}>Đăng ký học</Link> · <Link href="/student/forgot-password">Trợ giúp đăng nhập</Link></p>
        <p className="entry-help"><Link href="/login">Đăng nhập nhân viên</Link></p>
      </LoginEntry>
  );
}
