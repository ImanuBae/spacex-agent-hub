import { isOpenCourse, type PublicClass, type PublicOffer } from "@spacex/contracts";
import Link from "next/link";
import { connection } from "next/server";
import { gatewayFetch } from "../../lib/server-session";
import RelayStream from "../landing/RelayStream";
import PublicHeader from "../ui/PublicHeader";
import DemoCatalog from "./DemoCatalog";
import OrbitArt from "../ui/OrbitArt";
import "../landing/landing.css";
import "../ui/theme.css";
import "./courses.css";

export default async function CoursesView({ backdrop = false, registration = false }: { backdrop?: boolean; registration?: boolean }) {
  const Content = backdrop ? "div" : "main";
  const Title = backdrop ? "p" : "h1";
  let offers: PublicOffer[] | null = null;
  if (!backdrop) {
    await connection();
    try {
      const response = await gatewayFetch("/api/v1/public-offers");
      if (response.ok) offers = (await response.json()).data;
    } catch { /* The customer can still open the consultation. */ }
  }
  const classesByPackage = Object.fromEntries(await Promise.all((offers ?? [])
    .filter(offer => offer.sellable && (!isOpenCourse(offer.courseCode) || offer.selfStudy))
    .map(async ({ packageId }) => {
      const response = await gatewayFetch(`/api/v1/public-checkouts/classes/${packageId}`).catch(() => null);
      const classes: PublicClass[] | null = response?.ok ? (await response.json()).data : null;
      return [packageId, classes] as const;
    })));
  const nextClasses = Object.fromEntries(Object.entries(classesByPackage).map(([id, classes]) => [id,
    classes?.filter(cls => cls.availableSeats > 0)
      .sort((a, b) => (a.startsAt ? Date.parse(a.startsAt) : Infinity) - (b.startsAt ? Date.parse(b.startsAt) : Infinity))[0],
  ]));
  const nextClassesByMode = Object.fromEntries(Object.entries(classesByPackage).map(([id, classes]) => {
    const next = (mode: string) => classes?.filter(cls => cls.mode === mode && cls.availableSeats > 0)
      .sort((a, b) => (a.startsAt ? Date.parse(a.startsAt) : Infinity) - (b.startsAt ? Date.parse(b.startsAt) : Infinity))[0];
    return [id, { online: next("online"), onsite: next("onsite") }];
  }));
  const listed = registration ? offers?.filter(offer => nextClasses[offer.packageId]) : offers;
  const unavailable = Object.values(classesByPackage).some(classes => classes === null);
  const defaultBranchId = Object.values(nextClasses).find(Boolean)?.branchId ?? process.env.CHAT_BRANCH_ID;
  return (
    <div className={`ascend public-page course-page${backdrop ? "" : " relay-lit"}`}>
      {!backdrop && <RelayStream ambient />}
      {!backdrop && <a className="skip-link" href="#course-main">Đến nội dung chính</a>}
      <PublicHeader current="courses" backdrop={backdrop} />
      <Content id="course-main" tabIndex={-1}>
        <div className={`public-frame public-orbit course-intro ${backdrop ? "" : "orbit-hero"}`}>
          {!backdrop && <OrbitArt />}
          {!backdrop && <span className="public-chip"><i aria-hidden="true" />{registration ? "ĐĂNG KÝ LỚP · GIỮ CHỖ NGAY" : "DANH MỤC ĐÀO TẠO · TRỰC TUYẾN & TP.HCM"}</span>}
          <Title className="public-display">{registration ? <>Đăng ký <em>học</em></> : <>Khám phá <em>khóa học</em></>}</Title>
          <p>{registration ? "Chọn gói có lớp còn chỗ để xem lịch, giữ chỗ và thanh toán." : "Chọn khóa học phù hợp với mục tiêu, lịch học và ngân sách của bạn."}</p>
          {!backdrop && <a className="btn btn-outline" href="#course-results">{registration ? "Xem lớp nhận đăng ký" : "Xem danh mục"} <span aria-hidden="true">↓</span></a>}
        </div>
        {registration && listed?.length === 0 ? <section className="public-frame public-status" id="course-results">
          <h2>{unavailable ? "Chưa kiểm tra được lịch lớp" : "Chưa có lớp đang nhận đăng ký"}</h2>
          <p>{offers && offers.length > 0 && offers.every(offer => isOpenCourse(offer.courseCode) && !offer.selfStudy)
            ? "Danh mục hiện chỉ có học liệu mở. Liên hệ trung tâm để được hướng dẫn nhận quyền học."
            : "Liên hệ trung tâm để được tư vấn lịch lớp và cách nhận quyền học."}</p>
          <Link className="btn btn-primary" href="/lien-he">Liên hệ tư vấn</Link>
        </section> : listed ? <DemoCatalog catalog={listed} nextClasses={nextClasses} nextClassesByMode={nextClassesByMode} classCodes={Object.fromEntries(
          Object.entries(classesByPackage).map(([id, classes]) => [id, classes?.map(cls => cls.code) ?? []]),
        )} registration={registration} defaultBranchId={defaultBranchId} /> : !backdrop && <div className="public-frame public-status" id="course-results">
          <p role="alert">Chưa tải được danh sách khóa học.</p>
          <form action={registration ? "/student/register" : "/khoa-hoc"}><button className="btn btn-outline" type="submit">Tải lại danh mục</button></form>
        </div>}
      </Content>
      {!backdrop && <footer className="public-footer"><div className="public-frame">
        <Link href="/lien-he">Cần gợi ý chọn khóa? Liên hệ tư vấn <span aria-hidden="true">↗</span></Link>
      </div></footer>}
    </div>
  );
}
