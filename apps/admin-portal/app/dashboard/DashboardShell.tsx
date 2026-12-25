"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import Sidebar from "./components/Sidebar";
import LearningOrbitMark from "../landing/LearningOrbitMark";
import HubIcon from "./components/HubIcon";
import { AuthProvider, useAuth } from "../../src/context/AuthContext";
import { getMenuByRole, roleLabels } from "../../lib/roles";
import { inter } from "../ui/fonts";
import "./components/operations.css";
import "../ui/theme.css";
import "../ui/orbit.css";
import "./components/shell.css";
import "./components/screen13.css";
import "./components/admin-v5.css";
export default function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <DashboardContent>{children}</DashboardContent>
    </AuthProvider>
  );
}
function DashboardContent({ children }: { children: ReactNode }) {
  const { user, loading, error, reload } = useAuth(),
    router = useRouter(),
    pathname = usePathname();
  const [open, setOpen] = useState(false),
    [logoutError, setLogoutError] = useState("");
  const closeMenu = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!loading && !user && !error) {
      const review = new URLSearchParams(window.location.search).get("review");
      router.replace(pathname === "/dashboard/reconciliation" && review ? `/login?review=${encodeURIComponent(review)}` : "/login");
    }
  }, [user, loading, error, pathname, router]);
  async function logout() {
    try {
      const r = await fetch("/api/session/logout", { method: "POST" });
      if (!r.ok) throw new Error("Chưa đăng xuất được. Vui lòng thử lại.");
      await reload();
      router.replace("/login");
    } catch (e) {
      setLogoutError(e instanceof Error ? e.message : "Lỗi kết nối");
    }
  }
  if (loading)
    return (
      <div
        className={`hub-theme hub-session-state ${inter.className}`}
        role="status"
      >
        <span className="hub-brand-mark" aria-hidden="true"><LearningOrbitMark /></span>
        <p>Đang xác minh phiên…</p>
      </div>
    );
  if (error)
    return (
      <div
        className={`hub-theme hub-session-state ${inter.className}`}
        role="alert"
      >
        <p>{error}</p>
        <button onClick={() => void reload()}>Thử lại</button>
      </div>
    );
  if (!user) return null;
  const menu = getMenuByRole(user.role),
    allowed = menu.some(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    );
  const title =
    menu.find((item) => pathname === item.href)?.label ?? "Không gian làm việc";
  const live = [
    "/dashboard/overview",
    "/dashboard/course-analytics",
    "/dashboard/study-progress",
    "/dashboard/mailbox",
    "/dashboard/leads",
    "/dashboard/enrollments",
    "/dashboard/courses",
    "/dashboard/organization",
    "/dashboard/schedule",
    "/dashboard/classes",
    "/dashboard/availability",
    "/dashboard/class-changes",
    "/dashboard/adjustments",
    "/dashboard/adjustments/waitlist",
    "/dashboard/refunds",
    "/dashboard/finance",
    "/dashboard/reconciliation",
    "/dashboard/notifications",
    "/dashboard/operations",
  ].includes(pathname);
  const directorV5 = allowed && (user.role === "center_director" || user.role === "branch_director") &&
    (pathname === "/dashboard/overview" || pathname === "/dashboard/study-progress");
  if (directorV5) {
    const scopeLabel = user.role === "center_director" ? "Toàn trung tâm" : "Chi nhánh được cấp";
    const initials = user.name.trim().split(/\s+/).slice(-2).map(part => part[0]).join("");
    return <div className={"hub-theme hub-shell hub-admin13 admin-v5-shell " + inter.className} data-testid="admin-v5-shell">
      <div className="admin-v5-cosmic-backdrop" aria-hidden="true">
        <svg viewBox="0 0 1440 1200" fill="none" preserveAspectRatio="xMidYMin slice">
          <circle cx="1220" cy="140" r="320" stroke="#60A5FA" strokeOpacity={0.18} strokeDasharray="6 9" />
          <circle cx="1220" cy="140" r="480" stroke="#FACC15" strokeOpacity={0.1} />
        </svg>
      </div>
      <a className="hub-skip" href="#hub-main">Đến nội dung chính</a>
      <header className="admin-v5-topbar" inert={open}>
        <div className="admin-v5-topbar-inner">
          <div className="admin-v5-topbar-left">
            <Link className="admin-v5-brand" href="/" aria-label="SpaceX Agent Hub — Trang chủ">
              <span className="admin-v5-brand-mark"><Image src="/brand/spacex-mark-20261222.png" alt="" width={34} height={34} unoptimized /></span>
              <span className="admin-v5-brand-desktop">SpaceX Agent Hub</span><span className="admin-v5-brand-mobile">SpaceX Admin</span>
            </Link>
            <span className="admin-v5-badge admin-v5-badge-gold">Quản trị V5</span>
            <span className="admin-v5-scope-pill">{roleLabels[user.role]} · {scopeLabel}</span>
          </div>
          <div className="admin-v5-topbar-actions">
            <button type="button" className="admin-v5-mobile-menu" aria-label="Mở menu" aria-controls="hub-sidebar" aria-expanded={open} onClick={() => setOpen(true)}>
              Menu <HubIcon name="chevron" size={13} />
            </button>
            <details className="admin-v5-user-menu">
              <summary className="admin-v5-user-trigger" aria-label="Tài khoản nhân sự">
                <span className="admin-v5-avatar" aria-hidden="true">{initials}</span>
                <span className="admin-v5-user-name">{user.name}</span><span aria-hidden="true">▾</span>
              </summary>
              <div className="admin-v5-user-dropdown">
                <strong>{roleLabels[user.role]}</strong>
                <span>Phạm vi: {scopeLabel}</span>
                <span className="admin-v5-badge admin-v5-badge-info">✓ Quyền từ phiên xác thực</span>
                <Link className="hub-logout portal-home-link" href="/"><HubIcon name="home" size={16} /><span>Trang chủ</span></Link>
                <button className="hub-logout" aria-label="Đăng xuất" onClick={() => void logout()}><HubIcon name="logout" size={16} /><span>Đăng xuất</span></button>
              </div>
            </details>
          </div>
        </div>
      </header>
      <div className="admin-v5-workspace">
        <Sidebar isOpen={open} onClose={closeMenu} />
        <div className="hub-workbench" inert={open}>
          <main className="hub-canvas" id="hub-main" tabIndex={-1}>
            {logoutError && <p className="hub-notice" role="alert">{logoutError}</p>}
            {children}
          </main>
        </div>
      </div>
    </div>;
  }

  return (
    <div className={`hub-theme hub-shell hub-admin13 ${pathname === "/dashboard/availability" ? "hub-scheduling-shell" : pathname === "/dashboard/leads" ? "hub-crm-shell" : ""} ${inter.className}`}>
      <Sidebar isOpen={open} onClose={closeMenu} />
      <div className="hub-workbench" inert={open}>
        <a className="hub-skip" href="#hub-main">Đến nội dung chính</a>
        <header className="hub-topbar">
          <div className="hub-breadcrumb">
            <button
              type="button"
              className="hub-icon-button hub-menu-toggle"
              aria-label="Mở menu"
              aria-controls="hub-sidebar"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <HubIcon name="menu" />
            </button>
            <span>Không gian quản trị</span>
            <HubIcon name="chevron" size={13} />
            <strong>{title}</strong>
            <span className="admin13-scope">{roleLabels[user.role]}</span>
          </div>
          <div className="hub-topbar-actions">
            <Link className="hub-logout portal-home-link" href="/" aria-label="Trang chủ" title="Trang chủ">
              <HubIcon name="home" size={16} />
              <span>Trang chủ</span>
            </Link>
            <button className="hub-logout" aria-label="Đăng xuất" onClick={() => void logout()}>
              <HubIcon name="logout" size={16} />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>
        <main className="hub-canvas" id="hub-main" tabIndex={-1}>
          {logoutError && (
            <p className="hub-notice" role="alert">
              {logoutError}
            </p>
          )}
          {allowed ? (
            <>
              {!live && (
                <p className="hub-notice">
                  Chức năng đang được phát triển. Nội dung bên dưới là bản mẫu.
                </p>
              )}
              {children}
            </>
          ) : (
            <p role="alert">
              Bạn không có quyền truy cập trang này. Chọn chức năng được cấp
              trong menu.
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
