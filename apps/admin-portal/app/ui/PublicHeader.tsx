import Link from "next/link";
import { CartLink } from "../gio-hang/cart-storage";
import "../landing/relay-fonts/fonts.css";
import "./public.css";

export default function PublicHeader({ current, backdrop = false }: { current: "courses" | "contact" | "cart"; backdrop?: boolean }) {
  const links = <>
    <Link href="/khoa-hoc" aria-current={current === "courses" ? "page" : undefined}>Khóa học</Link>
    <Link href="/#roadmap">Lộ trình</Link>
    <Link href="/lien-he" aria-current={current === "contact" ? "page" : undefined}>Liên hệ</Link>
  </>;
  return <header className="public-header">
    <nav className="public-frame" aria-label="Điều hướng chính">
      <Link className="public-brand" href="/">SpaceX Agent Hub</Link>
      {!backdrop && <>
        <div className="public-nav">{links}</div>
        <div className="public-actions">
          <CartLink current={current === "cart"} />
          <Link className="btn btn-outline public-student" href="/student/login">Cổng học viên</Link>
          <details className="public-menu">
            <summary aria-label="Menu chính">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </summary>
            <div>{links}<Link href="/student/login">Cổng học viên</Link></div>
          </details>
        </div>
      </>}
    </nav>
  </header>;
}

export function PublicFooter() {
  return <footer className="public-footer"><div className="public-frame">
    <p>© 2026 SpaceX Agent Hub · Dự án mô phỏng SpaceX Việt Nam</p>
    <nav aria-label="Liên kết chân trang">
      <Link href="/khoa-hoc">Khóa học</Link>
      <Link href="/#roadmap">Lộ trình</Link>
      <Link href="/lien-he">Liên hệ</Link>
    </nav>
  </div></footer>;
}
