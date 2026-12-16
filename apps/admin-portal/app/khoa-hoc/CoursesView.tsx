import { isOpenCourse, type PublicClass, type PublicOffer } from "@spacex/contracts";
import Link from "next/link";
import { connection } from "next/server";
import { gatewayFetch } from "../../lib/server-session";
import PublicHeader from "../ui/PublicHeader";
import { inter } from "../ui/fonts";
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
    .filter(offer => offer.sellable)
    .map(async ({ packageId }) => {
      const response = await gatewayFetch(`/api/v1/public-checkouts/classes/${packageId}`).catch(() => null);
      const classes: PublicClass[] | null = response?.ok ? (await response.json()).data : null;
      return [packageId, classes] as const;
    })));
  const upcoming = Object.fromEntries(Object.entries(classesByPackage).map(([packageId, classes]) => {
    const open = classes?.filter(cls => cls.availableSeats > 0)
      .sort((a, b) => (a.startsAt ? Date.parse(a.startsAt) : Infinity) - (b.startsAt ? Date.parse(b.startsAt) : Infinity));
    return [packageId, open ? { online: open.find(cls => cls.mode === "online"), onsite: open.find(cls => cls.mode === "onsite") } : null];
  }));
  const listed = registration ? offers?.filter(offer => (upcoming[offer.packageId]?.online || upcoming[offer.packageId]?.onsite)) : offers;
  const unavailable = Object.values(upcoming).some(cls => cls === null);
  return (
    <div className={`ascend public-page course-page ${inter.className}`}>
      {!backdrop && <a className="skip-link" href="#course-main">Đến nội dung chính</a>}
      <PublicHeader current="courses" backdrop={backdrop} />
      <Content id="course-main" tabIndex={-1}>
        <div className={`public-frame public-orbit course-intro ${backdrop ? "" : "orbit-hero"}`}>
          {!backdrop && <OrbitArt />}
          <Title className="public-display">{registration ? <>Đăng ký <em>học</em></> : <>Khám phá <em>khóa học</em></>}</Title>
          <p>{registration ? "Chọn gói có lớp còn chỗ để xem lịch, giữ chỗ và thanh toán." : "Chọn khóa học phù hợp với mục tiêu, lịch học và ngân sách của bạn."}</p>
          {!backdrop && <a className="btn btn-outline" href="#course-results">{registration ? "Xem lớp nhận đăng ký" : "Xem danh mục"} <span aria-hidden="true">↓</span></a>}
        </div>
        {registration && listed?.length === 0 ? <section className="public-frame public-status" id="course-results">
          <h2>{unavailable ? "Chưa kiểm tra được lịch lớp" : "Chưa có lớp đang nhận đăng ký"}</h2>
          <p>{offers && offers.length > 0 && offers.every(offer => isOpenCourse(offer.courseCode))
            ? "Danh mục hiện chỉ có học liệu mở. Liên hệ trung tâm để được hướng dẫn nhận quyền học."
            : "Liên hệ trung tâm để được tư vấn lịch lớp và cách nhận quyền học."}</p>
          <Link className="btn btn-primary" href="/lien-he">Liên hệ tư vấn</Link>
        </section> : listed ? <DemoCatalog catalog={listed} nextClasses={upcoming} classCodes={Object.fromEntries(
          Object.entries(classesByPackage).map(([packageId, classes]) => [packageId, classes?.map(cls => cls.code) ?? []]),
        )} registration={registration} /> : !backdrop && <div className="public-frame public-status" id="course-results">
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
