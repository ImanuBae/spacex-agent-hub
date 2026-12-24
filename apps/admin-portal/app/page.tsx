import type { Metadata } from "next";
import { SPACE_X_SHARE_IMAGE } from "./brand-share-metadata";
import Landing from "./landing/Landing";
import { AuthProvider } from "../src/context/AuthContext";

export const metadata: Metadata = {
  title: "Khóa học và tư vấn demo | SpaceX Agent Hub",
  description:
    "Xem khóa học mẫu, học phí và số buổi. Hỏi thêm qua chat tư vấn.",
  openGraph: {
    images: [SPACE_X_SHARE_IMAGE],
    title: "Khóa học và tư vấn demo | SpaceX Agent Hub",
    description:
      "Xem khóa học mẫu và thử tìm gói phù hợp với chủ đề, ngân sách của bạn.",
    locale: "vi_VN",
    type: "website",
  },
};

export default function Home() {
  return <AuthProvider optional><Landing /></AuthProvider>;
}
