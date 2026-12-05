import type { CSSProperties } from "react";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { inter } from "../ui/fonts";
import CourseFan from "./CourseFan";
import Motion from "./Motion";
import Planet from "./Planet";
import Satellite from "./Satellite";
import "./landing.css";
import "./course-fan.css";

function Arrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14m-7-7 7 7-7 7" />
    </svg>
  );
}
function Brand() {
  return (
    <a href="#top" className="brand">
      <span className="brand-mark" aria-hidden="true">
        ▲
      </span>
      SpaceX Agent Hub
    </a>
  );
}
function Login({
  children = "Đăng nhập nhân viên",
}: {
  children?: React.ReactNode;
}) {
  return (
    <Link className="btn btn-primary" href="/login">
      {children}
      <Arrow />
    </Link>
  );
}
const footerColumns = [
  {
    title: "Nghiệp vụ",
    links: [
      ["Khóa & gói học", "#features"],
      ["Lớp & lịch", "#solutions"],
    ],
  },
  {
    title: "Lộ trình",
    links: [
      ["AI hỗ trợ", "#roadmap"],
      ["Hội thoại & CRM", "#roadmap"],
      ["Đăng ký & thanh toán", "#roadmap"],
    ],
  },
  {
    title: "Truy cập",
    links: [
      ["Cổng học viên", "/student/login"],
      ["Liên hệ tư vấn", "/lien-he"],
      ["Đăng nhập nhân viên", "/login"],
      ["Giới thiệu", "#gioi-thieu"],
      ["Về đầu trang", "#top"],
    ],
  },
];

export default function Landing() {
  return (
    <LandingLayout courseFan={
      <Suspense key="courses" fallback={<p className="course-fan-status" role="status">Đang tải khóa học…</p>}>
        <CourseFan />
      </Suspense>
    } />
  );
}

async function LandingLayout({ courseFan }: { courseFan: ReactNode }) {
  "use cache";
  return (
    <div className={`ascend ${inter.className}`} id="top">
      <Planet />
      <Motion />
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      <div className="page">
        <header className="hero">
          <nav className="nav" aria-label="Điều hướng chính">
            <Brand />
            <div className="nav-links">
              <Link href="/khoa-hoc">Khóa học</Link>
              <a href="#gioi-thieu">Giới thiệu</a>
              <Link href="/lien-he">Liên hệ</Link>
            </div>
            <Link href="/student/login" className="btn btn-ghost">
              Cổng học viên
            </Link>
          </nav>
          <div className="hero-inner">
            <h1 className="hero-title" data-reveal={60}>
              Tìm khóa học
              <br />
              phù hợp với bạn
            </h1>
            <p className="hero-sub" data-reveal={180}>
              Xem học phí, số buổi và hỏi thêm qua chat tư vấn.
            </p>
            <div className="hero-actions" data-reveal={300}>
              <Link className="btn public-catalog-cta" href="/khoa-hoc">
                Xem khóa học
              </Link>
              <Link className="btn btn-outline" href="/chat">
                Thử tư vấn
              </Link>
            </div>
          </div>
          <div className="logos" data-reveal={420}>
            <p className="logos-label">Phạm vi tổ chức dự kiến</p>
            <div className="logos-row">
              {[
                "Trung tâm TP.HCM",
                "Quận 1",
                "Thủ Đức",
                "Tân Bình",
                "Bình Thạnh",
                "Quận 7",
              ].map((name) => (
                <span className="logo" key={name}>
                  {name}
                </span>
              ))}
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          <div className="section">
            <section className="course-feature" id="features" aria-labelledby="course-feature-title">
              <div className="course-feature-copy">
                <h2 id="course-feature-title" data-reveal={0}>Khóa học<br /> &amp; gói học</h2>
                <p data-reveal={80}>Khám phá nội dung, học phí và số buổi của từng khóa học.</p>
                <Link className="btn public-catalog-cta" href="/khoa-hoc" data-reveal={160}>
                  Xem danh mục <Arrow />
                </Link>
              </div>
              {courseFan}
            </section>
            <section className="about" id="gioi-thieu" aria-labelledby="about-title">
              <div className="about-copy">
                <h2 id="about-title" data-reveal={0}>
                  Về SpaceX
                  <br />
                  Agent Hub
                </h2>
                <p data-reveal={80}>
                  Dự án mô phỏng quy trình tuyển sinh và quản lý lớp học
                  tại trung tâm tin học SpaceX Việt Nam.
                </p>
                <div className="about-audiences">
                  <div data-reveal={120}>
                    <h3>Dành cho người học</h3>
                    <p>Tìm khóa phù hợp với mục tiêu và hỏi về nội dung, học phí hoặc lịch học.</p>
                    <Link className="about-link" href="/chat">Chat tư vấn <Arrow /></Link>
                  </div>
                  <div data-reveal={190}>
                    <h3>Dành cho đội ngũ tuyển sinh</h3>
                    <p>Tra cứu lịch lớp, giảng viên và phòng học để phối hợp tư vấn theo chi nhánh.</p>
                    <a className="about-link" href="#solutions">Xem phần vận hành <Arrow /></a>
                  </div>
                </div>
              </div>
              <Satellite />
            </section>
          </div>
          <section
            className="section showcase"
            id="solutions"
            aria-labelledby="solutions-title"
          >
            <div className="showcase-grid">
              <div className="showcase-copy">
                <span className="eyebrow" data-reveal={0}>
                  Rõ lớp, rõ lịch, rõ chỗ
                </span>
                <h2 id="solutions-title" data-reveal={90}>
                  Nắm lịch lớp trước mỗi lượt tư vấn
                </h2>
                <p data-reveal={180}>
                  Tra cứu lớp theo khóa học, chi nhánh và khung giờ. Kiểm tra
                  điều kiện mở bán và chỗ còn trước khi thực hiện giữ chỗ kỹ
                  thuật trong môi trường demo.
                </p>
                <div data-reveal={270}>
                  <Login>Truy cập Portal</Login>
                </div>
              </div>
              <figure
                className="dashboard"
                data-ui="illustrative-preview"
                data-reveal={160}
              >
                <div className="dash-top">
                  <strong>Lịch lớp · Minh họa</strong>
                  <span className="dash-live">
                    <i />
                    DEMO
                  </span>
                </div>
                <div className="dash-bars" aria-hidden="true">
                  {[62, 88, 47, 95, 71, 80, 58].map((height) => (
                    <div
                      key={height}
                      className="dash-bar"
                      style={{ height: `${height}%` }}
                    />
                  ))}
                </div>
                <div className="dash-rows" aria-hidden="true">
                  {[90, 72, 48, 34].map((width, i) => (
                    <div className="dash-row" key={i}>
                      <span>Lớp minh họa {"ABCD"[i]}</span>
                      <div className="dash-track">
                        <div
                          className="dash-fill"
                          style={{ "--w": `${width}%` } as CSSProperties}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <figcaption>
                  Dữ liệu minh họa giao diện, không phản ánh số liệu vận hành.
                </figcaption>
              </figure>
            </div>
            <div className="stats">
              {[
                "Khóa & gói học",
                "Lớp & lịch học",
                "Giữ chỗ demo",
                "Vai trò & phạm vi",
              ].map((label, i) => (
                <div
                  className="stat"
                  data-reveal={i * 80}
                  key={label}
                >
                  <div className="stat-value">0{i + 1}</div>
                  <p className="stat-label">{label}</p>
                </div>
              ))}
            </div>
          </section>
          <section className="section cta" id="cta" aria-labelledby="cta-title">
            <div className="cta-card">
              <span className="eyebrow" data-reveal={60}>
                Sẵn sàng vào ca làm việc
              </span>
              <h2 id="cta-title" data-reveal={140}>
                Bắt đầu từ một góc nhìn rõ ràng
              </h2>
              <p data-reveal={220}>
                Đăng nhập bằng tài khoản được cấp để truy cập nghiệp vụ trong
                phạm vi của bạn. AI, hội thoại và thanh toán đang nằm trong lộ
                trình phát triển.
              </p>
              <div className="hero-actions" data-reveal={300}>
                <Login />
                <a className="btn btn-outline" href="#roadmap">
                  Xem lộ trình
                </a>
              </div>
            </div>
            <aside id="roadmap" className="roadmap" data-reveal={0}>
              <h3>Lộ trình phát triển</h3>
              <p>
                AI hỗ trợ, hộp thư chung, CRM, đăng ký, QR/thanh toán và cổng
                học viên đang được phát triển theo từng giai đoạn.
              </p>
            </aside>
            <footer className="footer">
              <div className="footer-brand">
                <Brand />
                <p>Không gian điều phối tuyển sinh cho SpaceX Việt Nam.</p>
              </div>
              <div className="footer-cols">
                {footerColumns.map(({ title, links }) => (
                  <div key={title}>
                    <h3>{title}</h3>
                    {links.map(([label, href]) => (
                      <Link key={label} href={href}>
                        {label}
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            </footer>
            <p className="copyright">
              © {new Date().getFullYear()} SpaceX Agent Hub · Dự án mô phỏng
              trung tâm tin học SpaceX Việt Nam.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
