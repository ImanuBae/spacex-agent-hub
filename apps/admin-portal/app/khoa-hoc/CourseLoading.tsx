import PublicHeader from "../ui/PublicHeader";
import "../landing/landing.css";
import "../ui/theme.css";

export default function CourseLoading({ children }: { children: string }) {
  return <div className="ascend public-page">
    <PublicHeader current="courses" />
    <main className="public-frame public-status" aria-busy="true"><p role="status">{children}</p></main>
  </div>;
}
