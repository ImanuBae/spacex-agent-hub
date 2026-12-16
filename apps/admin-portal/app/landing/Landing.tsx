import { Suspense } from "react";
import Link from "next/link";
import CourseCarousel, { FeaturedCourses, FeaturedRoadmap } from "./CourseCarousel";
import RelayIcon from "./RelayIcon";
import RelayStream from "./RelayStream";
import Roadmap from "./Roadmap";
import "./landing.css";
import "./course-carousel.css";
import "./relay-fonts/fonts.css";
import "./relay-landing.css";

const districts = ["Quận 1", "Thủ Đức", "Tân Bình", "Bình Thạnh", "Quận 7"];

function Brand() {
  return <a className="relay-brand" href="#top"><RelayIcon name="change_history" filled />SpaceX Agent Hub</a>;
}

export default function Landing() {
  return (
    <div className="ascend relay-6d" id="top">
      <RelayStream />
      <a className="skip-link" href="#main-content">Đến nội dung chính</a>
      <header className="relay-shell relay-header">
        <Brand />
        <nav className="relay-nav" aria-label="Điều hướng chính">
          <a href="#courses">Khóa học</a>
          <a href="#roadmap">Lộ trình</a>
          <a href="#contact">Liên hệ</a>
        </nav>
        <Link className="relay-button relay-secondary relay-student" href="/student/login">
          <RelayIcon name="rocket_launch" /> Cổng học viên
        </Link>
      </header>
      <main className="relay-shell" id="main-content" tabIndex={-1}>
        <section className="relay-hero" aria-labelledby="relay-hero-title">
          <div className="relay-hero-copy">
            <span className="relay-label relay-chip"><i aria-hidden="true" />RELAY EMERALD · 3D XOAY THEO CHUỘT</span>
            <h1 id="relay-hero-title">Tìm khóa học <em>phù hợp</em> với bạn</h1>
            <p>Di chuyển chuột để xoay vòng khóa học 3D, xem học phí, số buổi và khám phá lộ trình học tại TP.HCM.</p>
            <div className="relay-actions">
              <a className="relay-button relay-primary" href="#courses">Xem khóa học</a>
              <a className="relay-button relay-secondary" href="#roadmap"><RelayIcon name="route" /> Lộ trình 3D</a>
            </div>
            <span className="relay-label relay-muted">Trực tuyến &amp; TP.HCM · Có khóa dành cho người mới</span>
          </div>
          <Suspense fallback={<p className="relay-panel relay-orbit-status" role="status">Đang tải khóa học…</p>}>
            <FeaturedCourses />
          </Suspense>
        </section>
        <div className="relay-sections">
          <section className="relay-panel relay-areas" aria-labelledby="relay-areas-title">
            <div><span className="relay-label relay-accent">PHẠM VI TỔ CHỨC DỰ KIẾN</span><h2 id="relay-areas-title">Trung tâm TP.HCM</h2></div>
            <ul role="list">{districts.map((district) => <li className="relay-label" key={district}>{district}</li>)}</ul>
          </section>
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
          <Suspense fallback={<Roadmap />}><FeaturedRoadmap /></Suspense>
          <section className="relay-panel relay-staff" id="solutions" aria-labelledby="relay-staff-title">
            <div>
              <span className="relay-label relay-accent">SẴN SÀNG VÀO CA LÀM VIỆC</span>
              <h2 id="relay-staff-title">Bắt đầu từ một góc nhìn rõ ràng</h2>
              <p>Đăng nhập bằng tài khoản được cấp để truy cập nghiệp vụ trong phạm vi của bạn.</p>
            </div>
            <div className="relay-actions">
              <Link className="relay-button relay-primary" href="/login">Đăng nhập nhân viên</Link>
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
            <a href="#courses">Khóa &amp; gói học</a>
            <a href="#roadmap">Lộ trình học</a>
          </div>
          <div>
            <h2 className="relay-label relay-accent">LỘ TRÌNH</h2>
            <Link href="/chat">AI hỗ trợ</Link>
            <a href="#solutions">Hội thoại &amp; CRM</a>
            <a href="#courses">Đăng ký &amp; thanh toán</a>
          </div>
          <div>
            <h2 className="relay-label relay-accent">TRUY CẬP</h2>
            <Link href="/student/login">Cổng học viên</Link>
            <Link href="/lien-he">Liên hệ tư vấn</Link>
            <Link href="/login">Đăng nhập nhân viên</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
