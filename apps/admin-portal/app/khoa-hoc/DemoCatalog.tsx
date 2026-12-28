"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { isOpenCourse, type PublicClass, type PublicOffer } from "@spacex/contracts";
import { dateTime, money } from "../../lib/services/classes";
import { AddOnlinePackage } from "../gio-hang/cart-storage";
import CourseCover from "./CourseCover";
import CourseRatingBadge from "./CourseRatingBadge";
import { FavoriteCourse } from "./CourseInterest";
import { courseTopic, levels, modes } from "./course-roadmaps";

const categories = ["Tất cả", "Lập trình", "Dữ liệu", "Toán", "Kinh doanh", "Thiết kế"] as const;
const searchText = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

export default function DemoCatalog({ catalog, nextClasses, nextClassesByMode, classCodes, registration, defaultBranchId }: {
  catalog: PublicOffer[]; nextClasses: Record<string, PublicClass | undefined>; nextClassesByMode: Record<string, { online?: PublicClass; onsite?: PublicClass }>;
  classCodes: Record<string, string[]>; registration: boolean; defaultBranchId?: string;
}) {
  const params = useSearchParams();
  const [query, setQuery] = useState(() => (params.get("q") ?? "").slice(0, 100));
  const [category, setCategory] = useState(() => categories.find(item => item === params.get("topic")) ?? "Tất cả");
  const [mode, setMode] = useState<"online" | "onsite" | null>(() => params.get("mode") === "online" ? "online" : params.get("mode") === "onsite" ? "onsite" : null);
  const [ranked, setRanked] = useState<{ query: string; packageIds: string[] } | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const trimmedQuery = query.trim();

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const search = new URLSearchParams({ q: trimmedQuery });
        if (defaultBranchId) search.set("branchId", defaultBranchId);
        const response = await fetch(`/api/v1/public-offers?${search.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          setRanked(null);
          return;
        }
        const payload = await response.json() as { data?: { packageId?: string }[] };
        const packageIds = Array.isArray(payload.data)
          ? payload.data.map(item => item?.packageId).filter((id): id is string => typeof id === "string" && id.length > 0)
          : [];
        setRanked({ query: trimmedQuery, packageIds });
      } catch {
        if (!controller.signal.aborted) setRanked(null);
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, defaultBranchId]);

  const normalized = searchText(trimmedQuery);
  const matchesFacet = (offer: PublicOffer) =>
    (!mode || (registration ? Boolean(nextClassesByMode[offer.packageId]?.[mode]) : offer.deliveryModes.includes(mode))) &&
    (category === "Tất cả" || courseTopic(offer.courseCode) === category);
  const localOffers = catalog.filter(offer =>
    matchesFacet(offer) &&
    searchText([offer.courseName, offer.packageName, offer.courseCode, offer.packageCode,
      ...(classCodes[offer.packageId] ?? [])].join(" ")).includes(normalized)
  ).sort((a, b) => Number(Boolean(nextClasses[b.packageId])) - Number(Boolean(nextClasses[a.packageId])));
  const activeRanked = trimmedQuery.length >= 2 && ranked?.query === trimmedQuery && ranked.packageIds.length > 0 ? ranked.packageIds : null;
  const offers = activeRanked ? (() => {
    const byId = new Map(catalog.map(offer => [offer.packageId, offer]));
    const ordered: PublicOffer[] = [];
    const seen = new Set<string>();
    for (const pkgId of activeRanked) {
      const offer = byId.get(pkgId);
      if (offer && !seen.has(pkgId) && matchesFacet(offer)) {
        ordered.push(offer);
        seen.add(pkgId);
      }
    }
    for (const offer of localOffers) {
      if (!seen.has(offer.packageId)) {
        ordered.push(offer);
        seen.add(offer.packageId);
      }
    }
    return ordered;
  })() : localOffers;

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

  function updateMode(next: typeof mode) {
    setMode(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("mode", next);
    else url.searchParams.delete("mode");
    window.history.replaceState(null, "", url);
  }

  function resetFilters() {
    updateFilters("", "Tất cả");
    updateMode(null);
    resultsHeading.current?.focus();
  }

  return (
    <div className="public-frame course-content">
      <section aria-labelledby="course-results">
        <div className="course-results">
          <h2 id="course-results" ref={resultsHeading} tabIndex={-1}>
            {registration ? "Gói học có lớp còn chỗ" : "Danh mục khóa học"}
          </h2>
          <p role="status">{offers.length} gói học</p>
        </div>
        <div className="course-toolbar">
          <div className="course-filters" role="group" aria-label="Lọc theo hình thức">
            <button type="button" aria-pressed={mode === null} onClick={() => updateMode(null)}>Tất cả hình thức</button>
            <button type="button" aria-pressed={mode === "online"} onClick={() => updateMode("online")}>Lớp online</button>
            <button type="button" aria-pressed={mode === "onsite"} onClick={() => updateMode("onsite")}>Lớp offline</button>
          </div>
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
          <label className="course-search">
            <span className="sr-only">Tìm theo tên, mã khóa, mã gói hoặc mã lớp</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <input
              type="search"
              maxLength={100}
              placeholder="Tìm theo tên hoặc mã"
              value={query}
              onChange={event => updateFilters(event.target.value, category)}
            />
          </label>
        </div>
        {offers.length ? (
          <ul className="course-grid" role="list">
            {offers.map(offer => {
              const next = mode ? nextClassesByMode[offer.packageId]?.[mode] : nextClasses[offer.packageId];
              return (
                <li key={offer.packageId}>
                  <article className="course-card">
                    <CourseCover code={offer.courseCode} />
                    <div className="course-card-body">
                      <p className="course-mode">{levels[offer.level] ?? offer.level} · {offer.deliveryModes.map(mode => modes[mode] ?? mode).join(" / ")}</p>
                      <h3>{offer.courseName}</h3>
                      <p className="course-package">{offer.packageName}</p>
                      <CourseRatingBadge average={offer.ratingAverage} count={offer.ratingCount} compact />
                      <div className="course-fee">
                        <strong>{isOpenCourse(offer.courseCode) && !offer.selfStudy ? "Học liệu mở" : money(offer.priceVnd)}</strong>
                        <span>{offer.sessionCount} {isOpenCourse(offer.courseCode) ? "bài" : "buổi"}</span>
                      </div>
                      {next?.startsAt && <p className="course-next">Khai giảng {dateTime(next.startsAt)} · Còn {next.availableSeats} chỗ</p>}
                      <FavoriteCourse courseId={offer.courseId} packageId={offer.packageId} />

                      <Link className="course-detail-link" href={`/khoa-hoc/${offer.packageId}?from=${query ? "search" : "catalog"}`}>Xem chi tiết<span className="sr-only"> {offer.packageName}</span><span aria-hidden="true">↗</span></Link>
                      {(next || (mode !== "onsite" && nextClassesByMode[offer.packageId]?.online)) && <div className="course-card-actions">
                        {mode !== "onsite" && nextClassesByMode[offer.packageId]?.online && <AddOnlinePackage packageId={offer.packageId} compact />}
                        {next && <Link className="btn btn-primary" href={`/khoa-hoc/${offer.packageId}${mode === "onsite" ? "?mode=onsite" : ""}#course-registration`} scroll={false}>Đăng ký học<span className="sr-only"> {offer.packageName}</span></Link>}
                      </div>}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        ) : <p className="course-empty">{catalog.length ? "Không tìm thấy khóa học phù hợp với bộ lọc." : "Chưa có khóa học công khai."}</p>}
        {!offers.length && !!catalog.length && (
          <button type="button" className="btn btn-outline course-reset" onClick={resetFilters}>Xem tất cả gói</button>
        )}
      </section>
    </div>
  );
}
