import Link from "next/link";
import { CartLink } from "../gio-hang/cart-storage";
import Brand from "../landing/Brand";
import RelayIcon from "../landing/RelayIcon";
import "./public.css";

export default function PublicHeader({ current, backdrop = false }: { current: "courses" | "contact" | "cart"; backdrop?: boolean }) {
  return <header className="public-header">
    <nav className="public-frame" aria-label="Điều hướng chính">
      <Brand />
      {!backdrop && <>
        <div className="public-nav">
          <Link href="/">Trang chủ</Link>
          <Link href="/khoa-hoc" aria-current={current === "courses" ? "page" : undefined}>Khóa học</Link>
          <Link href="/lien-he" aria-current={current === "contact" ? "page" : undefined}>Liên hệ</Link>
          <CartLink current={current === "cart"} />
        </div>
        <Link className="btn btn-ghost public-portal-cta" href="/student/login">
          <RelayIcon name="rocket_launch" />
          <span>Cổng học viên</span>
        </Link>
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
