import type { PublicOffer } from "@spacex/contracts";
import { connection } from "next/server";
import { cache } from "react";
import { gatewayFetch } from "../../lib/server-session";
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
  ["OER-DATA-CS50SQL", "SQL"],
  ["OER-MATH-LINEAR-ALGEBRA", "Đại số"],
  ["OER-MATH-CALCULUS", "Giải tích"],
  ["OER-DATA-DEEP-LEARNING", "Học sâu"],
  ["OER-CODE-CS50P", "Python"],
  ["OER-DATA-CS50AI", "AI Python"],
  ["OER-CODE-CS50WEB", "Web Dev"],
  ["OER-CODE-CS50CYBER", "An ninh"],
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
  const entries = featured.flatMap(([code, label]) => {
    const offers = groups.find(([offer]) => offer.courseCode === code);
    return offers ? [{ offers, label }] : [];
  });
  return <CourseOrbit courses={entries.length ? entries : groups.slice(0, 8).map(offers => ({
    offers, label: offers[0].courseName,
  }))} />;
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
