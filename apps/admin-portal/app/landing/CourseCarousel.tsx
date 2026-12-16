import type { PublicOffer } from "@spacex/contracts";
import { connection } from "next/server";
import { gatewayFetch } from "../../lib/server-session";
import CourseCarouselCards from "./CourseCarouselCards";

export default async function CourseCarousel() {
  await connection();
  let offers: PublicOffer[] | null = null;
  try {
    const response = await gatewayFetch("/api/v1/public-offers");
    if (response.ok) offers = (await response.json()).data;
  } catch { /* Keep the landing page available while the catalog is offline. */ }

  if (!offers?.length) {
    return <p className="course-carousel-status">{offers ? "Chưa có khóa học công khai." : "Chưa tải được danh sách khóa học."}</p>;
  }

  const courses = new Map<string, PublicOffer[]>();
  for (const offer of offers) {
    const packages = courses.get(offer.courseId);
    if (packages) packages.push(offer);
    else courses.set(offer.courseId, [offer]);
  }

  return <CourseCarouselCards courses={[...courses.values()]} />;
}
