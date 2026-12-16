"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { isOpenCourse, type PublicClass, type PublicOffer } from "@spacex/contracts";
import { dateTime, money } from "../../lib/services/classes";
import { AddOnlinePackage } from "../gio-hang/cart-storage";
import CourseCover from "./CourseCover";
import { courseTopic, levels, modes } from "./course-roadmaps";

const categories = ["Tất cả", "Lập trình", "Dữ liệu", "Toán", "Kinh doanh", "Thiết kế"] as const;
const searchText = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

export default function DemoCatalog({ catalog, nextClasses, classCodes, registration }: {
  catalog: PublicOffer[]; nextClasses: Record<string, { online?: PublicClass; onsite?: PublicClass } | null | undefined>;
  classCodes: Record<string, string[]>; registration: boolean;
}) {
  const params = useSearchParams();
  const [query, setQuery] = useState(() => (params.get("q") ?? "").slice(0, 100));
  const [category, setCategory] = useState(() => categories.find(item => item === params.get("topic")) ?? "Tất cả");
  const [mode, setMode] = useState<"online" | "onsite">("online");
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const normalized = searchText(query.trim());
  const offers = catalog.filter(offer =>
    (registration ? Boolean(nextClasses[offer.packageId]?.[mode]) : offer.deliveryModes.includes(mode)) &&
    (category === "Tất cả" || courseTopic(offer.courseCode) === category) &&
    searchText([offer.courseName, offer.packageName, offer.courseCode, offer.packageCode,
      ...(classCodes[offer.packageId] ?? [])].join(" ")).includes(normalized)
  ).sort((a, b) => Number(Boolean(nextClasses[b.packageId]?.[mode])) - Number(Boolean(nextClasses[a.packageId]?.[mode])));

  function updateFilters(query: string, category: (typeof categories)[number]) {
    setQuery(query);
    setCategory(category);
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if (category !== "Tất cả") url.searchParams.set("topic", category);
    else url.searchParams.delete("topic");
    window.history.replaceState(null, "", url);
  }

  function resetFilters() {
    updateFilters("", "Tất cả");
    resultsHeading.current?.focus();
  }

  return (
    <div className="public-frame course-content">
      <section aria-labelledby="course-results">
        <div className="course-filters course-delivery-filters" role="group" aria-label="Hình thức học">
          <button type="button" aria-pressed={mode === "online"} onClick={() => { setMode("online"); updateFilters(query, "Tất cả"); }}>Lớp online</button>
          <button type="button" aria-pressed={mode === "onsite"} onClick={() => { setMode("onsite"); updateFilters(query, "Tất cả"); }}>Lớp offline</button>
        </div>
        <div className="course-toolbar">
          <label className="course-search">
            <span className="sr-only">Tìm theo tên, mã khóa, mã gói hoặc mã lớp</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <input
              type="search"
              maxLength={100}
              placeholder="Tìm theo tên khóa học, mã gói hoặc lớp"
              value={query}
              onChange={event => updateFilters(event.target.value, category)}
            />
          </label>
          <div className="course-filters" role="group" aria-label="Lọc theo chủ đề">
            {categories.filter(item => item === "Tất cả" || catalog.some(offer => courseTopic(offer.courseCode) === item)).map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={item === category}
                onClick={() => updateFilters(query, item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <div className="course-results">
          <h2 id="course-results" ref={resultsHeading} tabIndex={-1}>
            {registration ? "Gói học có lớp còn chỗ" : "Danh mục khóa học"}
          </h2>
          <p role="status">{offers.length} gói học</p>
        </div>
        {offers.length ? (
          <ul className="course-grid" role="list">
            {offers.map(offer => {
              const next = nextClasses[offer.packageId]?.[mode];
              return (
                <li key={offer.packageId}>
                  <article className="course-card">
                    <CourseCover code={offer.courseCode} />
                    <div className="course-card-body">
                      <h3>{offer.courseName}</h3>
                      <p className="course-package">{offer.packageName}</p>
                      <p className="course-mode">{levels[offer.level] ?? offer.level} · {offer.deliveryModes.map(mode => modes[mode] ?? mode).join(" / ")}</p>
                      <div className="course-fee">
                        <strong>{isOpenCourse(offer.courseCode) && !offer.selfStudy ? "Học liệu mở" : money(offer.priceVnd)}</strong>
                        <span>{offer.sessionCount} {isOpenCourse(offer.courseCode) ? "bài" : "buổi"}</span>
                      </div>
                      {next?.startsAt && <p className="course-next">Khai giảng {dateTime(next.startsAt)} · Còn {next.availableSeats} chỗ</p>}
                    </div>
                    <div className="course-card-actions">
                      <Link className="btn btn-outline" href={`/khoa-hoc/${offer.packageId}`}>Xem chi tiết<span className="sr-only"> {offer.packageName}</span></Link>
                      {next?.mode === "online" && <>
                        <AddOnlinePackage packageId={offer.packageId} />
                        {registration && <Link className="course-detail-link" href={`/khoa-hoc/${offer.packageId}#course-registration`} scroll={false}>Đăng ký học</Link>}
                      </>}
                      {next?.mode === "onsite" && <Link className="btn btn-primary" href={`/khoa-hoc/${offer.packageId}?mode=onsite#course-registration`} scroll={false}>Đăng ký học<span className="sr-only"> {offer.packageName}</span></Link>}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        ) : <p className="course-empty">{catalog.length ? "Không tìm thấy khóa học phù hợp với bộ lọc." : "Chưa có khóa học công khai."}</p>}
        {!offers.length && (query || category !== "Tất cả") && (
          <button type="button" className="btn btn-outline course-reset" onClick={resetFilters}>Xem tất cả gói</button>
        )}
      </section>
    </div>
  );
}
