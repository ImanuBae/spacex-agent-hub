import { isOpenCourse, type PublicOffer } from "@spacex/contracts";
import { connection } from "next/server";
import { cache } from "react";
import { gatewayFetch } from "../../lib/server-session";
import { money } from "../../lib/services/classes";
import { levels, modes } from "../khoa-hoc/course-roadmaps";
import CourseCarouselCards from "./CourseCarouselCards";
import CourseOrbit from "./CourseOrbit";
import Roadmap from "./Roadmap";
import { roadmapStages } from "./roadmap-stages";

const getCourses = cache(async () => {
  let offers: PublicOffer[] | null = null;
  try {
    const response = await gatewayFetch("/api/v1/public-offers");
    if (response.ok) offers = (await response.json()).data;
  } catch { /* Keep the landing page available while the catalog is offline. */ }

  if (!offers) return null;
  const courses = new Map<string, PublicOffer[]>();
  for (const offer of offers) {
    const packages = courses.get(offer.courseId);
    if (packages) packages.push(offer);
    else courses.set(offer.courseId, [offer]);
  }

  return [...courses.values()];
});

const featured = [
  ["OER-DATA-CS50SQL", "SQL", "database"],
  ["OER-MATH-LINEAR-ALGEBRA", "Đại số", "functions"],
  ["OER-MATH-CALCULUS", "Giải tích", "show_chart"],
  ["OER-DATA-DEEP-LEARNING", "Học sâu", "hub"],
  ["OER-CODE-CS50P", "Python", "code"],
  ["OER-DATA-CS50AI", "AI Python", "neurology"],
  ["OER-CODE-CS50WEB", "Web Dev", "web"],
  ["OER-CODE-CS50CYBER", "An ninh", "shield"],
] as const;

function primaryPackage(packages: PublicOffer[]) {
  return packages.find((offer) => "selfStudy" in offer && offer.selfStudy) ?? packages[0];
}

export default async function CourseCarousel() {
  await connection();
  const courses = await getCourses();
  if (!courses?.length) {
    return <p className="course-carousel-status">{courses ? "Chưa có khóa học công khai." : "Chưa tải được danh sách khóa học."}</p>;
  }
  return <CourseCarouselCards courses={courses} />;
}

export async function FeaturedCourses() {
  await connection();
  const groups = await getCourses();
  if (!groups?.length) {
    return <p className="relay-panel relay-orbit-status">{groups ? "Chưa có khóa học công khai." : "Chưa tải được khóa học cho vòng xoay."}</p>;
  }
  const featuredOffers = featured.flatMap(([code, label, icon]) => {
    const packages = groups.find(([offer]) => offer.courseCode === code);
    return packages ? [{ offer: primaryPackage(packages), label, icon }] : [];
  });
  const entries = featuredOffers.length ? featuredOffers : groups.slice(0, 8).map((packages) => ({
    offer: primaryPackage(packages), label: packages[0].courseName, icon: "school",
  }));
  return <CourseOrbit courses={entries.map(({ offer, label, icon }) => {
    const openCourse = isOpenCourse(offer.courseCode);
    return {
      code: offer.courseCode,
      label,
      icon,
      name: offer.courseName,
      level: levels[offer.level] ?? offer.level,
      meta: [`${offer.sessionCount} ${openCourse ? "bài" : "buổi"}`, ...offer.deliveryModes.map((mode) => modes[mode] ?? mode)].join(" · "),
      summary: offer.description ?? null,
      price: !openCourse || ("selfStudy" in offer && offer.selfStudy) ? money(offer.priceVnd) : "Học liệu mở",
    };
  })} />;
}

export async function FeaturedRoadmap() {
  await connection();
  const courses = await getCourses();
  const lessons = roadmapStages.map((stage) => {
    let count = 0;
    for (const code of stage.codes) {
      const packages = courses?.find(([course]) => course.courseCode === code);
      if (!packages) return null;
      count += primaryPackage(packages).sessionCount;
    }
    return count;
  });
  return <Roadmap lessons={lessons} />;
}
