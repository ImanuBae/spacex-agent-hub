import { Suspense } from "react";
import Link from "next/link";
import { ChatButton } from "../chat/ChatWidget";
import { inter } from "../ui/fonts";
import CourseCarousel, { FeaturedCourses, FeaturedShowcase } from "./CourseCarousel";
import LearningOrbitMark from "./LearningOrbitMark";
import LessonShowcaseReel from "./LessonShowcaseReel";
import PortalLink from "./PortalLink";
import RelayIcon from "./RelayIcon";
import RelayStream from "./RelayStream";
import "./landing.css";
import "./course-carousel.css";
import "./relay-landing.css";
import "./cosmic-landing.css";

function Brand({ showBadge = false }: { showBadge?: boolean }) {
  return (
    <a className="relay-brand" href="#top">
      {showBadge ? (
        <span className="cosmic-brand-badge" aria-hidden="true">
          <LearningOrbitMark size={26} />
        </span>
      ) : (
        <LearningOrbitMark size={24} />
      )}
      <span>SpaceX Agent Hub</span>
    </a>
  );
}

export default function Landing() {
  return (
    <div className={`ascend relay-6d cosmic-landing ${inter.variable}`} id="top">
      <div className="cosmic-backdrop" aria-hidden="true">
        <svg viewBox="0 0 1440 2400" fill="none" preserveAspectRatio="xMidYMin slice" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="nebulaBlueHero" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#1D4ED8" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#060D1E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="nebulaGoldHero" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FACC15" stopOpacity="0.20" />
              <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#060D1E" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="orbitalStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#FACC15" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.06" />
            </linearGradient>
          </defs>
          <ellipse cx="980" cy="360" rx="580" ry="310" fill="url(#nebulaBlueHero)" />
          <ellipse cx="380" cy="480" rx="430" ry="210" fill="url(#nebulaGoldHero)" />
          <ellipse cx="720" cy="1480" rx="640" ry="300" fill="url(#nebulaBlueHero)" opacity="0.58" />
          <g stroke="url(#orbitalStroke)" strokeWidth="1.2">
            <circle cx="840" cy="390" r="330" strokeDasharray="6 8" opacity="0.48" />
            <circle cx="840" cy="390" r="520" opacity="0.36" />
            <circle cx="840" cy="390" r="740" strokeDasharray="3 10" opacity="0.28" />
            <ellipse cx="760" cy="420" rx="800" ry="260" transform="rotate(-14 760 420)" opacity="0.44" />
            <ellipse cx="720" cy="1460" rx="870" ry="285" transform="rotate(8 720 1460)" opacity="0.28" />
          </g>
        </svg>
      </div>
      <RelayStream variant="cosmic" />
      <a className="skip-link" href="#main-content">Đến nội dung chính</a>
      <header className="cosmic-header">
        <div className="relay-shell relay-header">
          <Brand showBadge />
          <nav className="relay-nav" aria-label="Điều hướng chính">
            <Link href="/" aria-current="page">Trang chủ</Link>
            <Link href="/khoa-hoc">Khóa học</Link>
            <Link href="/lien-he">Liên hệ</Link>
          </nav>
          <PortalLink className="relay-button relay-secondary relay-student" portal="current" />
        </div>
      </header>
      <main className="relay-shell" id="main-content" tabIndex={-1}>
        <section className="relay-hero" aria-labelledby="relay-hero-title">
          <div className="relay-hero-copy">
            <h1 id="relay-hero-title">
              Tìm khóa học <em className="cosmic-hero-em">phù hợp</em> với bạn
            </h1>
            <p>Khám phá khóa học trực tuyến và tại TP.HCM. Xem lộ trình, học phí và nội dung từng khóa.</p>
            <div className="relay-actions">
              <Link className="relay-button relay-primary" href="/khoa-hoc">Xem khóa học</Link>
              <ChatButton className="relay-button relay-secondary cursor-pointer" aria-controls="consultation-chat">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.7-3.2A8.5 8.5 0 1 1 21 11.5Z" />
                  <path d="M9 11.5h7" />
                </svg>
                Tư vấn
              </ChatButton>
            </div>
            <span className="relay-label relay-muted">Trực tuyến &amp; TP.HCM · Có khóa dành cho người mới</span>
          </div>
          <Suspense fallback={<p className="relay-panel relay-orbit-status" role="status">Đang tải khóa học…</p>}>
            <FeaturedCourses />
          </Suspense>
        </section>
        <div className="relay-sections">
          <section id="courses" className="relay-courses" aria-labelledby="relay-courses-title">
            <div className="relay-panel relay-course-heading" id="features">
              <div>
                <span className="relay-label relay-accent">DANH MỤC ĐÀO TẠO</span>
                <h2 id="relay-courses-title">Khóa học &amp; gói học</h2>
              </div>
              <Link className="relay-button relay-primary" href="/khoa-hoc">Xem danh mục <RelayIcon name="north_east" /></Link>
            </div>
            <Suspense fallback={<p className="course-carousel-status" role="status">Đang tải danh mục…</p>}>
              <CourseCarousel />
            </Suspense>
          </section>
          <Suspense fallback={<LessonShowcaseReel courses={[]} />}>
            <FeaturedShowcase />
          </Suspense>
          <section className="relay-panel relay-staff" id="solutions" aria-labelledby="relay-staff-title">
            <div>
              <span className="relay-label relay-accent">SẴN SÀNG VÀO CA LÀM VIỆC</span>
              <h2 id="relay-staff-title">Bắt đầu từ một góc nhìn rõ ràng</h2>
              <p>Đăng nhập bằng tài khoản được cấp để truy cập nghiệp vụ trong phạm vi của bạn.</p>
            </div>
            <div className="relay-actions">
              <PortalLink className="relay-button relay-primary" portal="staff" />
              <a className="relay-button relay-secondary" href="#roadmap">Xem lộ trình</a>
            </div>
          </section>
        </div>
      </main>
      <footer className="relay-footer" id="contact">
        <div className="relay-shell relay-footer-grid">
          <div id="gioi-thieu">
            <Brand />
            <p>Không gian điều phối tuyển sinh cho SpaceX Việt Nam.</p>
            <small className="relay-label">© 2026 SpaceX Agent Hub · Dự án mô phỏng SpaceX Việt Nam</small>
          </div>
          <div>
            <h2 className="relay-label relay-accent">NGHIỆP VỤ</h2>
            <Link href="/khoa-hoc">Khóa &amp; gói học</Link>
            <a href="#roadmap">Lộ trình học</a>
          </div>
          <div>
            <h2 className="relay-label relay-accent">LỘ TRÌNH</h2>
            <Link href="/chat">AI hỗ trợ</Link>
            <a href="#solutions">Hội thoại &amp; CRM</a>
            <Link href="/khoa-hoc">Đăng ký &amp; thanh toán</Link>
          </div>
          <div>
            <h2 className="relay-label relay-accent">TRUY CẬP</h2>
            <PortalLink portal="student" />
            <Link href="/lien-he">Liên hệ tư vấn</Link>
            <PortalLink portal="staff" />
          </div>
        </div>
      </footer>
    </div>
  );
}
