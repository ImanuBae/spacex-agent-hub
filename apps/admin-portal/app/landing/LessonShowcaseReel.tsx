"use client";

import type { PublicOffer } from "@spacex/contracts";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { money } from "../../lib/services/classes";
import { levels } from "../khoa-hoc/course-roadmaps";
import CoursePreview, { showsPrice } from "./CoursePreview";
import LearningOrbitMark from "./LearningOrbitMark";

function PlayIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

type LessonItem = {
  title: string;
  chapter: string;
  summary: string;
  dur: string;
};

type ShowcaseCourse = {
  code: string;
  pill: string;
  name: string;
  shortName: string;
  level: string;
  source: string;
  price: string;
  tags: string;
  grad: string;
  lessons: LessonItem[];
};

const SLIDE_MS = 5000;

const showcaseCourses: ShowcaseCourse[] = [
  {
    code: "OER-CODE-CICD",
    pill: "KHÓA HỌC CI/CD VỚI GITHUB ACTIONS",
    name: "CI/CD với GitHub Actions",
    shortName: "CI/CD với GitHub Actions",
    level: "Trung cấp",
    source: "SpaceX Việt Nam · Tự học online",
    price: "2.000 ₫",
    tags: "#CICD #GitHubActions",
    grad: "linear-gradient(135deg,#0f295c,#1d4ed8 55%,#06122c)",
    lessons: [
      { title: "Tách workflow thành các công việc", chapter: "Chương 1 · TỔ CHỨC KIỂM THỬ TỰ ĐỘNG · SpaceX Việt Nam", summary: "Sự kiện khởi động workflow, phân tách các job chạy song song trên runner và điều kiện đóng gói.", dur: "Video 08:15" },
      { title: "Tạo workflow chạy theo yêu cầu", chapter: "Chương 1 · TỔ CHỨC KIỂM THỬ TỰ ĐỘNG · SpaceX Việt Nam", summary: "Tổ chức tệp .github/workflows, sự kiện workflow_dispatch và cấu hình jobs, runs-on, steps.", dur: "Video 10:40" },
      { title: "Cố định đầu vào cho kiểm thử", chapter: "Chương 1 · TỔ CHỨC KIỂM THỬ TỰ ĐỘNG · SpaceX Việt Nam", summary: "Cài đúng cây phụ thuộc với npm ci, thiết lập Node và chặn bước đóng gói khi test trả mã lỗi.", dur: "Video 11:25" },
      { title: "Lưu và chuyển sản phẩm build", chapter: "Chương 2 · BÀN GIAO BẢN DỰNG · SpaceX Việt Nam", summary: "Dùng upload-artifact, download-artifact và cache để lưu bản dựng sạch giữa các job.", dur: "Video 09:50" },
      { title: "Mô phỏng phát hành có kiểm soát", chapter: "Chương 2 · BÀN GIAO BẢN DỰNG · SpaceX Việt Nam", summary: "Ràng buộc needs giữa build và preview, tách môi trường thử và quy trình rollback an toàn.", dur: "Video 12:10" },
    ],
  },
  {
    code: "OER-DATA-PANDAS",
    pill: "KHÓA HỌC PHÂN TÍCH DỮ LIỆU BẰNG PANDAS",
    name: "Phân tích dữ liệu bằng pandas trong Python",
    shortName: "Phân tích dữ liệu pandas",
    level: "Trung cấp",
    source: "SpaceX Việt Nam · Tự học online",
    price: "2.000 ₫",
    tags: "#Pandas #Python",
    grad: "linear-gradient(135deg,#0c2c5a,#0284c7 55%,#07132c)",
    lessons: [
      { title: "Nạp CSV và kiểm tra kiểu dữ liệu", chapter: "Chương 1 · ĐỌC VÀ BIẾN ĐỔI DỮ LIỆU · SpaceX Việt Nam", summary: "Đọc orders.csv bằng pd.read_csv, giữ nguyên số 0 đầu mã đơn và kiểm tra dtypes.", dur: "Video 09:20" },
      { title: "Lọc dòng và chọn cột trên DataFrame", chapter: "Chương 1 · ĐỌC VÀ BIẾN ĐỔI DỮ LIỆU · SpaceX Việt Nam", summary: "Tạo mặt nạ điều kiện kết hợp với toán tử & và trích cột chính xác qua orders.loc.", dur: "Video 10:05" },
      { title: "Tạo cột tính toán theo từng dòng", chapter: "Chương 1 · ĐỌC VÀ BIẾN ĐỔI DỮ LIỆU · SpaceX Việt Nam", summary: "Kiểm tra giá trị thiếu isna(), tính doanh thu theo từng dòng và xác nhận tổng bằng assert.", dur: "Video 08:45" },
      { title: "Tổng hợp dữ liệu theo nhóm", chapter: "Chương 2 · ĐỐI SOÁT BÁO CÁO · SpaceX Việt Nam", summary: "Dùng groupby và agg để tính tổng, trung bình và phân biệt số dòng với số mã đơn duy nhất.", dur: "Video 11:30" },
      { title: "Ghép bảng không nhân bản doanh thu", chapter: "Chương 2 · ĐỐI SOÁT BÁO CÁO · SpaceX Việt Nam", summary: "Ghép bảng tra cứu với validate=\"many_to_one\" và xuất báo cáo CSV sạch lỗi.", dur: "Video 12:00" },
    ],
  },
  {
    code: "OER-CODE-REACT",
    pill: "KHÓA HỌC REACT THỰC HÀNH GIAO DIỆN",
    name: "React thực hành xây giao diện tìm kiếm",
    shortName: "React thực hành giao diện",
    level: "Trung cấp",
    source: "SpaceX Việt Nam · Tự học online",
    price: "2.000 ₫",
    tags: "#ReactJS #Frontend",
    grad: "linear-gradient(135deg,#172554,#2563eb 58%,#08122b)",
    lessons: [
      { title: "Tạo component đầu tiên", chapter: "Chương 1 · THẺ SẢN PHẨM TÁI SỬ DỤNG · SpaceX Việt Nam", summary: "Viết hàm component trả JSX, tái sử dụng ProductCard và kiểm tra cây phần tử trên trình duyệt.", dur: "Video 07:50" },
      { title: "Truyền dữ liệu qua props", chapter: "Chương 1 · THẺ SẢN PHẨM TÁI SỬ DỤNG · SpaceX Việt Nam", summary: "Truyền name, price, available từ App xuống thẻ con và xử lý trạng thái hết hàng rõ ràng.", dur: "Video 09:15" },
      { title: "Hiển thị danh sách ổn định", chapter: "Chương 2 · TRẠNG THÁI VÀ BỘ LỌC · SpaceX Việt Nam", summary: "Render mảng sản phẩm bằng map với id làm key ổn định khi đổi thứ tự hoặc lọc dữ liệu.", dur: "Video 08:40" },
      { title: "Lưu từ khóa bằng useState", chapter: "Chương 2 · TRẠNG THÁI VÀ BỘ LỌC · SpaceX Việt Nam", summary: "Kết nối ô nhập tìm kiếm với state và lọc theo từ khóa không phân biệt hoa thường.", dur: "Video 10:35" },
      { title: "Đồng bộ bộ lọc và số kết quả", chapter: "Chương 2 · TRẠNG THÁI VÀ BỘ LỌC · SpaceX Việt Nam", summary: "Nâng state lên cha chung để SearchBar, ResultCount và ProductList luôn khớp nhau.", dur: "Video 11:10" },
    ],
  },
  {
    code: "OER-CODE-DOCKER",
    pill: "KHÓA HỌC DOCKER ĐÓNG GÓI ỨNG DỤNG",
    name: "Docker thực hành đóng gói ứng dụng web",
    shortName: "Docker đóng gói ứng dụng",
    level: "Cơ bản",
    source: "SpaceX Việt Nam · Tự học online",
    price: "2.000 ₫",
    tags: "#Docker #DevOps",
    grad: "linear-gradient(135deg,#0c2856,#0ea5e9 55%,#07132b)",
    lessons: [
      { title: "Phân biệt image và container", chapter: "Chương 1 · TỪ MÃ NGUỒN ĐẾN CONTAINER · SpaceX Việt Nam", summary: "Hiểu mẫu image nền, trạng thái riêng của từng container và cách phân tách tên, cổng.", dur: "Video 08:30" },
      { title: "Đóng gói trang tĩnh với Dockerfile", chapter: "Chương 1 · TỪ MÃ NGUỒN ĐẾN CONTAINER · SpaceX Việt Nam", summary: "Khai báo FROM nginx:alpine, COPY tệp nguồn và build image gắn tag phiên bản v1.", dur: "Video 09:45" },
      { title: "Quan sát lưu trữ ngoài container", chapter: "Chương 1 · TỪ MÃ NGUỒN ĐẾN CONTAINER · SpaceX Việt Nam", summary: "Tạo Docker volume độc lập với vòng đời container để giữ dữ liệu an toàn khi khởi động lại.", dur: "Video 10:15" },
      { title: "Mô tả dịch vụ bằng Compose", chapter: "Chương 2 · VẬN HÀNH ỨNG DỤNG MẪU · SpaceX Việt Nam", summary: "Gom cấu hình image, cổng và volume vào compose.yaml và vận hành bằng docker compose up.", dur: "Video 11:00" },
      { title: "Đọc nhật ký và xác nhận bản mới", chapter: "Chương 2 · VẬN HÀNH ỨNG DỤNG MẪU · SpaceX Việt Nam", summary: "Kiểm tra logs HTTP 200/404, build bản v2 và đối chiếu song song hai phiên bản dịch vụ.", dur: "Video 09:20" },
    ],
  },
  {
    code: "OER-DATA-POWERBI",
    pill: "KHÓA HỌC POWER BI BÁO CÁO TƯƠNG TÁC",
    name: "Power BI từ bảng thô đến báo cáo tương tác",
    shortName: "Power BI báo cáo tương tác",
    level: "Trung cấp",
    source: "SpaceX Việt Nam · Tự học online",
    price: "2.000 ₫",
    tags: "#PowerBI #DAX",
    grad: "linear-gradient(135deg,#1b2852,#ca8a04 60%,#091532)",
    lessons: [
      { title: "Nạp dữ liệu mẫu vào Power BI Desktop", chapter: "Chương 1 · CHUẨN HÓA BẢNG BÁN HÀNG · SpaceX Việt Nam", summary: "Kết nối tệp sales.csv qua Get Data và mở Transform Data để kiểm tra cột, định dạng.", dur: "Video 08:10" },
      { title: "Làm sạch bảng thô với Power Query", chapter: "Chương 1 · CHUẨN HÓA BẢNG BÁN HÀNG · SpaceX Việt Nam", summary: "Cố định kiểu Text cho OrderID, Whole Number cho Amount và chuẩn hóa chuỗi bằng Trim.", dur: "Video 09:40" },
      { title: "Viết thước đo DAX tính KPI", chapter: "Chương 2 · THIẾT KẾ BÁO CÁO MỘT TRANG · SpaceX Việt Nam", summary: "Tạo measure Revenue, Orders và AvgOrder bằng SUM, COUNTROWS và DIVIDE an toàn.", dur: "Video 11:20" },
      { title: "Bộ lọc slicer và tương tác biểu đồ", chapter: "Chương 2 · THIẾT KẾ BÁO CÁO MỘT TRANG · SpaceX Việt Nam", summary: "Gắn slicer theo kênh bán hàng và đối chiếu tự động số liệu trên các thẻ KPI.", dur: "Video 10:05" },
      { title: "Bàn giao báo cáo có thể kiểm tra", chapter: "Chương 2 · THIẾT KẾ BÁO CÁO MỘT TRANG · SpaceX Việt Nam", summary: "Refresh dữ liệu đơn hàng mới, thêm bảng đối soát chi tiết và đóng gói tệp PBIX.", dur: "Video 09:55" },
    ],
  },
  {
    code: "OER-DATA-CS50SQL",
    pill: "KHÓA HỌC CƠ SỞ DỮ LIỆU VỚI SQL",
    name: "Cơ sở dữ liệu với SQL",
    shortName: "Cơ sở dữ liệu với SQL",
    level: "Cơ bản",
    source: "Harvard CS50 · SpaceX Việt Nam",
    price: "2.000 ₫",
    tags: "#SQL #Data",
    grad: "linear-gradient(135deg,#0f295c,#2563eb 55%,#06122c)",
    lessons: [
      { title: "Week 0: Querying — Truy vấn SQL", chapter: "Chương 1 · TRUY VẤN DỮ LIỆU · SpaceX Việt Nam", summary: "Làm chủ SELECT, WHERE, ORDER BY, LIMIT và tổng hợp dữ liệu bằng hàm aggregate.", dur: "Video 58:12" },
      { title: "Week 1: Relating — Liên kết bảng", chapter: "Chương 1 · TRUY VẤN DỮ LIỆU · SpaceX Việt Nam", summary: "Hiểu khóa chính, khóa ngoại, JOIN nhiều bảng và truy vấn lồng nhau.", dur: "Video 64:05" },
      { title: "Week 2: Designing — Thiết kế bảng", chapter: "Chương 2 · THIẾT KẾ CSDL · SpaceX Việt Nam", summary: "Chuẩn hóa lược đồ, chọn kiểu dữ liệu và ràng buộc toàn vẹn CREATE TABLE.", dur: "Video 54:20" },
      { title: "Week 3: Writing — Giao dịch dữ liệu", chapter: "Chương 2 · THIẾT KẾ CSDL · SpaceX Việt Nam", summary: "INSERT, UPDATE, DELETE an toàn và bảo vệ dữ liệu nhất quán bằng Transaction.", dur: "Video 51:40" },
      { title: "Week 4: Viewing — View & Bảo mật", chapter: "Chương 3 · TỐI ƯU HỆ THỐNG · SpaceX Việt Nam", summary: "Tạo bảng ảo View, ẩn thông tin nhạy cảm và đơn giản hóa báo cáo lặp lại.", dur: "Video 49:18" },
      { title: "Week 5: Optimizing — Chỉ mục SQL", chapter: "Chương 3 · TỐI ƯU HỆ THỐNG · SpaceX Việt Nam", summary: "Tăng tốc truy vấn hàng triệu dòng với B-Tree Index và phân tích EXPLAIN QUERY PLAN.", dur: "Video 56:30" },
      { title: "Week 6: Scaling — Mở rộng MySQL/PG", chapter: "Chương 3 · TỐI ƯU HỆ THỐNG · SpaceX Việt Nam", summary: "Chuyển từ SQLite lên PostgreSQL/MySQL, phân quyền và nhân bản chịu tải cao.", dur: "Video 62:10" },
    ],
  },
  {
    code: "OER-DATA-CS50AI",
    pill: "KHÓA HỌC NHẬP MÔN AI VỚI PYTHON",
    name: "Nhập môn AI với Python",
    shortName: "Nhập môn AI với Python",
    level: "Trung cấp",
    source: "Harvard CS50 · SpaceX Việt Nam",
    price: "2.000 ₫",
    tags: "#AI #Python",
    grad: "linear-gradient(135deg,#172554,#eab308 58%,#08122b)",
    lessons: [
      { title: "Week 0: Search — Tìm kiếm BFS, DFS & A*", chapter: "Chương 1 · TÌM KIẾM & TRI THỨC · SpaceX Việt Nam", summary: "Xây dựng agent tìm đường đi tối ưu và chiến lược Minimax cho trò chơi đối kháng.", dur: "Video 52:10" },
      { title: "Week 1: Knowledge — Suy luận logic", chapter: "Chương 1 · TÌM KIẾM & TRI THỨC · SpaceX Việt Nam", summary: "Biểu diễn tri thức mệnh đề và để AI tự suy diễn kết luận từ dữ kiện đã cho.", dur: "Video 59:40" },
      { title: "Week 2: Uncertainty — Xác suất Bayes", chapter: "Chương 2 · XÁC SUẤT & TỐI ƯU · SpaceX Việt Nam", summary: "Mô hình hóa bất định bằng Mạng Bayes, chuỗi Markov và thuật toán PageRank.", dur: "Video 61:15" },
      { title: "Week 3: Optimization — Tối ưu ràng buộc", chapter: "Chương 2 · XÁC SUẤT & TỐI ƯU · SpaceX Việt Nam", summary: "Giải bài toán lập lịch và phân bổ tài nguyên bằng leo đồi và mô phỏng tôi luyện.", dur: "Video 55:30" },
      { title: "Week 4: Learning — Học máy có giám sát", chapter: "Chương 3 · HỌC MÁY & NƠ-RON · SpaceX Việt Nam", summary: "Huấn luyện mô hình phân loại k-NN, Perceptron và học tăng cường Q-Learning.", dur: "Video 64:22" },
      { title: "Week 5: Neural Networks — Mạng nơ-ron", chapter: "Chương 3 · HỌC MÁY & NƠ-RON · SpaceX Việt Nam", summary: "Lan truyền ngược, mạng tích chập CNN nhận diện hình ảnh với TensorFlow/PyTorch.", dur: "Video 58:45" },
      { title: "Week 6: Language — Xử lý ngôn ngữ AI", chapter: "Chương 3 · HỌC MÁY & NƠ-RON · SpaceX Việt Nam", summary: "Phân tích cú pháp, nhúng vector từ ngữ và cơ chế Attention trong Transformer.", dur: "Video 66:18" },
    ],
  },
];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

export default function LessonShowcaseReel({ courses = [] }: { courses?: PublicOffer[][] }) {
  const router = useRouter();
  const [slide, setSlide] = useState({ courseIdx: 0, lessonIdx: 0 });
  const { courseIdx, lessonIdx } = slide;
  const [selected, setSelected] = useState<PublicOffer[] | null>(null);
  const hoveringRef = useRef(false);
  const selectedRef = useRef(false);
  const elapsedRef = useRef(0);
  const lastNowRef = useRef(0);
  const barRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    selectedRef.current = Boolean(selected);
  }, [selected]);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;

    function tick(now: number) {
      if (!motion.matches && !document.hidden) {
        if (lastNowRef.current) {
          const dt = Math.min(now - lastNowRef.current, 100);
          if (!hoveringRef.current && !selectedRef.current) {
            elapsedRef.current += dt;
            if (barRef.current) {
              barRef.current.style.transform = `scaleX(${Math.min(1, elapsedRef.current / SLIDE_MS).toFixed(4)})`;
            }
            if (elapsedRef.current >= SLIDE_MS) {
              elapsedRef.current = 0;
              setSlide((prev) => {
                const len = showcaseCourses[prev.courseIdx].lessons.length;
                if (prev.lessonIdx + 1 < len) {
                  return { courseIdx: prev.courseIdx, lessonIdx: prev.lessonIdx + 1 };
                }
                return { courseIdx: (prev.courseIdx + 1) % showcaseCourses.length, lessonIdx: 0 };
              });
              return;
            }
          }
        }
        lastNowRef.current = now;
      } else {
        lastNowRef.current = 0;
      }
      raf = requestAnimationFrame(tick);
    }

    lastNowRef.current = 0;
    if (barRef.current) {
      barRef.current.style.transform = `scaleX(${Math.min(1, elapsedRef.current / SLIDE_MS).toFixed(4)})`;
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [courseIdx, lessonIdx]);

  const active = showcaseCourses[courseIdx];
  const lesson = active.lessons[lessonIdx] ?? active.lessons[0];
  const total = active.lessons.length;
  const num = lessonIdx + 1;
  const nextCourse = showcaseCourses[(courseIdx + 1) % showcaseCourses.length];
  const nextHint =
    num < total
      ? `Tiếp theo: Bài ${pad2(num + 1)} · ${active.lessons[lessonIdx + 1].title}`
      : `Hết khóa · Tự chuyển sang: ${nextCourse.shortName}`;

  const matchedOffers =
    courses.find((group) => group[0]?.courseCode.toUpperCase() === active.code.toUpperCase()) ?? null;
  const primaryOffer = matchedOffers?.[0];
  const priced = matchedOffers?.filter(showsPrice) ?? [];
  const liveLevel = primaryOffer ? levels[primaryOffer.level] ?? primaryOffer.level : active.level;
  const livePrice = matchedOffers
    ? priced.length
      ? (matchedOffers.length > 1 ? "Từ " : "") + money(Math.min(...priced.map((o) => o.priceVnd)))
      : "Học liệu mở"
    : active.price;
  const coverSrc = `/course-covers/${active.code.toLowerCase()}-v6.webp`;

  function openCourse() {
    if (matchedOffers?.length) {
      setSelected(matchedOffers);
    } else {
      router.push("/khoa-hoc");
    }
  }

  return (
    <section id="roadmap" className="sx-reel-section" aria-labelledby="sx-reel-heading">
      <div className="sx-reel-wrap">
        <div className="sx-reel-heading">
          <span className="relay-label sx-reel-eyebrow">TRÌNH CHIẾU KHÓA HỌC · SPACEX VIỆT NAM</span>
          <h2 id="sx-reel-heading">Khám phá từng bài học theo lộ trình</h2>
          <p className="relay-label relay-muted">Di chuột vào để tạm dừng · Bấm vào thẻ để xem chi tiết khóa học</p>
        </div>

        <div
          className="sx-lesson-card"
          role="button"
          tabIndex={0}
          aria-haspopup={matchedOffers?.length ? "dialog" : undefined}
          aria-label={`Xem chi tiết khóa học ${primaryOffer?.courseName ?? active.name}`}
          onMouseEnter={() => {
            hoveringRef.current = true;
          }}
          onMouseLeave={() => {
            hoveringRef.current = false;
            lastNowRef.current = performance.now();
          }}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-dot]")) return;
            openCourse();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              if ((e.target as HTMLElement).closest("[data-dot]")) return;
              e.preventDefault();
              openCourse();
            }
          }}
        >
          <svg className="sx-card-arcs" viewBox="0 0 280 280" fill="none" aria-hidden="true">
            <circle cx="170" cy="110" r="95" stroke="rgba(96,165,250,0.28)" strokeWidth="1" />
            <circle cx="170" cy="110" r="145" stroke="rgba(96,165,250,0.18)" strokeWidth="1" />
          </svg>

          <div className="sx-card-top">
            <div className="sx-card-brand">
              <span className="sx-card-mark">
                <LearningOrbitMark size={26} />
              </span>
              <div className="sx-card-brand-copy">
                <div className="sx-card-brand-title">
                  SPACE<span className="sx-blue">X</span> <span className="sx-gold-sub">VIỆT NAM</span>
                </div>
                <div className="sx-card-brand-meta">GIÁO DỤC &amp; ĐÀO TẠO ỨNG DỤNG AI</div>
              </div>
            </div>
            <span className="relay-label sx-card-index">
              Khóa {pad2(courseIdx + 1)}/{pad2(showcaseCourses.length)} · {liveLevel} · {livePrice}
            </span>
          </div>

          <div className="sx-card-pill-row">
            <span className="sx-course-pill">{active.pill}</span>
            <span className="relay-label sx-next-hint">{nextHint}</span>
          </div>

          <div className="sx-card-stage sx-slide-in" key={`${active.code}-${lessonIdx}`}>
            <div className="sx-lesson-counter">
              <span className="sx-lesson-label">BÀI</span>
              <div className="sx-lesson-nums">
                <span className="sx-lesson-num">{pad2(num)}</span>
                <span className="sx-lesson-total">/ {pad2(total)}</span>
              </div>
              <span className="sx-lesson-bar" aria-hidden="true" />
            </div>

            <div className="sx-video-window">
              <div className="sx-window-bar">
                <div className="sx-window-dots" aria-hidden="true">
                  <span className="sx-wdot-rose" />
                  <span className="sx-wdot-amber" />
                  <span className="sx-wdot-emerald" />
                </div>
                <span className="relay-label sx-window-title">
                  {active.shortName} · Bài {pad2(num)}/{pad2(total)}
                </span>
              </div>

              <div className="sx-video-frame" style={{ background: active.grad }}>
                <Image
                  src={coverSrc}
                  alt=""
                  fill
                  sizes="(max-width: 639px) 320px, 380px"
                  className="sx-video-img"
                  unoptimized
                />
                <span className="sx-video-scrim" aria-hidden="true" />
                <div className="sx-video-lines" aria-hidden="true">
                  <span className="sx-dur-pill">{lesson.dur}</span>
                  <span className="sx-skel-line sx-skel-80" />
                  <span className="sx-skel-line sx-skel-100" />
                  <span className="sx-skel-line sx-skel-65" />
                </div>
                <span className="sx-play-btn" aria-hidden="true">
                  <PlayIcon size={26} />
                </span>
              </div>

              <div className="sx-countdown-track" aria-hidden="true">
                <span ref={barRef} className="sx-countdown-fill" />
              </div>
            </div>
          </div>

          <div className="sx-card-copy sx-slide-in" key={`copy-${active.code}-${lessonIdx}`}>
            <h3>{lesson.title}</h3>
            <p className="sx-card-chapter">{lesson.chapter}</p>
            <p className="sx-card-summary">{lesson.summary}</p>
          </div>

          <div className="sx-card-actions">
            <span className="relay-button relay-primary sx-action-pill">
              <PlayIcon size={14} />
              <span>{lesson.dur} · Xem chi tiết khóa học</span>
            </span>
            <span className="sx-source-pill">{active.source}</span>
          </div>

          <div className="sx-progress">
            <div className="sx-progress-head relay-label">
              <span className="sx-progress-label">TIẾN ĐỘ KHÓA HỌC</span>
              <span className="sx-progress-count">
                {num}/{total} bài
              </span>
            </div>
            <div className="sx-dots" role="group" aria-label="Chọn bài học">
              {Array.from({ length: total }, (_, idx) => {
                const cls =
                  idx < lessonIdx ? "sx-dot is-done" : idx === lessonIdx ? "sx-dot is-current" : "sx-dot";
                return (
                  <button
                    key={idx}
                    type="button"
                    data-dot={idx}
                    aria-label={`Chuyển tới bài ${idx + 1}`}
                    aria-current={idx === lessonIdx ? "true" : undefined}
                    className={cls}
                    onClick={(e) => {
                      e.stopPropagation();
                      elapsedRef.current = 0;
                      lastNowRef.current = performance.now();
                      setSlide((prev) => ({ courseIdx: prev.courseIdx, lessonIdx: idx }));
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="sx-card-foot">
            <span className="sx-foot-url">spacex.ap.vn/khoa-hoc</span>
            <span className="relay-label sx-foot-tags">{active.tags}</span>
          </div>
        </div>
      </div>

      <CoursePreview offers={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
