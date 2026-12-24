import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isOpenCourse, type PublicClass, type PublicOffer, type PublicOfferDetail } from "@spacex/contracts";
import { gatewayFetch } from "../../../lib/server-session";
import { studentCoursePath } from "../../../lib/student-destination";
import { money } from "../../../lib/services/classes";
import { ChatButton } from "../../chat/ChatWidget";
import PublicHeader, { PublicFooter } from "../../ui/PublicHeader";
import { AddOnlinePackage } from "../../gio-hang/cart-storage";
import { courseRoadmap, courseTopic, levels, modes } from "../course-roadmaps";
import OrbitArt from "../../ui/OrbitArt";
import CourseCover from "../CourseCover";
import CourseLoading from "../CourseLoading";
import CourseRatingBadge from "../CourseRatingBadge";
import Checkout from "./Checkout";
import CourseCurriculumPreview from "./CourseCurriculumPreview";
import CourseReviewsSection from "./CourseReviewsSection";
import { CourseView, FavoriteCourse } from "../CourseInterest";
import "../../landing/landing.css";
import "../../ui/theme.css";
import "../courses.css";
import "./checkout.css";

type CourseProps = { params: Promise<{ packageId: string }>; searchParams: Promise<{ mode?: string }> };

export default function CoursePage({ params, searchParams }: CourseProps) {
  return <Suspense fallback={<CourseLoading>Đang tải chi tiết gói học…</CourseLoading>}><CourseDetails params={params} searchParams={searchParams} /></Suspense>;
}

async function CourseDetails({ params, searchParams }: CourseProps) {
  await connection();
  const { packageId } = await params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(packageId)) notFound();
  const response = await gatewayFetch(`/api/v1/public-offers/${packageId}?outline=1`).catch(() => null);
  if (response?.status === 404) notFound();
  const offer: PublicOfferDetail | null = response?.ok ? (await response.json()).data : null;
  const open = offer !== null && isOpenCourse(offer.courseCode);
  const accessOnly = open && !offer?.selfStudy;
  const topic = offer && courseTopic(offer.courseCode);
  const [classResponse, catalogResponse] = await Promise.all([
    offer?.sellable ? gatewayFetch(`/api/v1/public-checkouts/classes/${packageId}`).catch(() => null) : null,
    topic ? gatewayFetch("/api/v1/public-offers").catch(() => null) : null,
  ]);
  const classes: PublicClass[] | null = classResponse?.ok ? (await classResponse.json()).data : null;
  const roadmap = offer && courseRoadmap(offer.courseCode);
  const onsite = (await searchParams).mode === "onsite";
  const signupClasses = onsite ? classes?.filter(cls => cls.mode === "onsite") ?? null : classes;
  const available = signupClasses?.some(cls => cls.availableSeats > 0);
  const canAdd = !onsite && classes?.some(cls => cls.mode === "online" && cls.availableSeats > 0);
  const catalog: PublicOffer[] = catalogResponse?.ok ? (await catalogResponse.json()).data : [];
  const related = catalog.filter(row => row.courseId !== offer?.courseId && courseTopic(row.courseCode) === topic)
    .filter((row, index, all) => all.findIndex(other => other.courseId === row.courseId) === index).slice(0, 4);
  const outline = offer?.outline ?? [];
  const language = offer?.learning?.language?.replace(/^Tiếng /, "tiếng ");
  const audience = roadmap?.audience ?? (open && topic && offer ? `Người muốn tự học ${topic.toLocaleLowerCase("vi")} ở trình độ ${(levels[offer.level] ?? offer.level).toLocaleLowerCase("vi")}${language ? ` bằng ${language}` : ""}.` : null);

  return <div className="ascend public-page course-page">
    <a className="skip-link" href="#course-main">Đến nội dung chính</a>
    <PublicHeader current="courses" />
    <main className="public-frame course-content course-checkout" id="course-main" tabIndex={-1}>
      <Link className="offer-back" href="/khoa-hoc"><span aria-hidden="true">←</span> Tất cả khóa học</Link>
      {offer ? <>
        <header className="offer-hero orbit-hero">
          <OrbitArt />
          <div className="offer-heading">
            <div className="offer-heading-top">
              <p className="offer-package">{offer.packageName} · {levels[offer.level] ?? offer.level}</p>
              <a className="offer-rating-link" href="#offer-reviews">
                <CourseRatingBadge average={offer.ratingAverage} count={offer.ratingCount} />
              </a>
            </div>
            <h1 className="public-display">{offer.courseName}</h1>
            <p>{offer.goal || offer.description}</p>
            <dl className="offer-facts">
              {!accessOnly && <div><dt>Học phí</dt><dd>{money(offer.priceVnd)}</dd></div>}
              <div><dt>Thời lượng</dt><dd>{offer.sessionCount} {open ? "bài" : "buổi"}</dd></div>
              <div><dt>Hình thức</dt><dd>{offer.selfStudy ? "Tự học online" : offer.deliveryModes.map(mode => modes[mode] ?? mode).join(" / ")}</dd></div>
            </dl>
            <div className="checkout-actions">
              <FavoriteCourse courseId={offer.courseId} packageId={offer.packageId} />
              {accessOnly
                ? <Link className="btn btn-primary" href={studentCoursePath(offer.courseCode)}>Đăng nhập để mở học liệu</Link>
                : canAdd ? <AddOnlinePackage packageId={offer.packageId} />
                  : available ? <a className="btn btn-primary" href="#course-registration">Đăng ký học</a>
                    : <Link className="btn btn-primary" href="/lien-he">Tư vấn lịch lớp</Link>}
              {canAdd && <a className="btn btn-outline" href="#course-registration">Đăng ký học</a>}
              {canAdd && classes?.some(cls => cls.mode === "onsite" && cls.availableSeats > 0) &&
                <Link className="btn btn-outline" href={`/khoa-hoc/${packageId}?mode=onsite#course-registration`}>Đăng ký lớp offline</Link>}
              {open && !accessOnly && <Link className="btn btn-outline" href={studentCoursePath(offer.courseCode)}>Mở học liệu đã có quyền</Link>}
              {(roadmap || outline.length > 0) && <a className="btn btn-outline" href="#offer-roadmap">Xem nội dung khóa học <span aria-hidden="true">↓</span></a>}
            </div>
            {accessOnly && <p>Chưa có quyền học? <Link className="sp-text-link" href="/lien-he">Liên hệ trung tâm để được hướng dẫn cấp quyền.</Link></p>}
            {!accessOnly && !available && <p>{!offer.sellable ? "Gói học hiện ngừng nhận đăng ký." : !classes ? "Chưa kiểm tra được lịch lớp." : classes.length ? "Các lớp hiện đã hết chỗ." : "Chưa có lớp nhận đăng ký."}</p>}
          </div>
          <CourseCover code={offer.courseCode} />
        </header>
        <div className="offer-body">
          <div className="offer-content">
            {offer.description && <section><h2>Mô tả</h2><p>{offer.description}</p></section>}
            {audience && <section><h2>Dành cho ai</h2><p>{audience}</p></section>}
            {(roadmap || offer.goal) && <section aria-labelledby="offer-goal">
              <h2 id="offer-goal">Bạn sẽ đạt được gì?</h2>
              {roadmap ? <ul className="offer-outcomes">
                {roadmap.outcomes.map(outcome => <li key={outcome}>{outcome}</li>)}
              </ul> : <p>{offer.goal}</p>}
            </section>}
          </div>
          {accessOnly
            ? <aside className="checkout-panel"><h2>Nhận quyền học liệu</h2><p>Liên hệ trung tâm và cho biết tên khóa học để được hướng dẫn cấp quyền. Khi đã có quyền, đăng nhập bằng email đã xác minh để mở bài giảng.</p><ChatButton className="btn btn-outline">Hỏi tư vấn</ChatButton></aside>
            : <div id="course-registration" tabIndex={-1}><Checkout offer={offer} classes={signupClasses} /></div>}
        </div>
        {(roadmap || outline.length > 0) && (
          <CourseCurriculumPreview
            courseCode={offer.courseCode}
            courseName={offer.courseName}
            outline={outline}
            fallbackStages={roadmap?.stages}
            openCourse={open}
            hasRegistration={Boolean(available)}
          />
        )}
        <CourseReviewsSection
          courseId={offer.courseId}
          packageId={offer.packageId}
          initialAverage={offer.ratingAverage}
          initialCount={offer.ratingCount}
          initialBreakdown={offer.ratingBreakdown}
          initialReviews={offer.reviews}
        />
        {related.length > 0 && <section className="offer-related-section"><h2>Khóa học liên quan</h2><ul className="offer-related">
          {related.map(row => <li key={row.courseId}><Link href={`/khoa-hoc/${row.packageId}`}>{row.courseName}</Link></li>)}
        </ul></section>}
        <CourseView packageId={offer.packageId} />
      </> : <section className="public-status">
        <h1 className="public-display">Chi tiết gói học</h1>
        <p role="alert">Chưa tải được gói học.</p>
        <a className="btn btn-outline" href={`/khoa-hoc/${packageId}`}>Tải lại gói học</a>
        <ChatButton className="btn btn-ghost">Hỏi tư vấn</ChatButton>
      </section>}
    </main>
    <PublicFooter />
  </div>;
}
