import Link from "next/link";
import LearningOrbitMark from "./LearningOrbitMark";

export default function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      href="/"
      className="hub-brand-link"
      aria-label="SpaceX Agent Hub — Trang chủ"
      onClick={onClick}
    >
      <span className="hub-brand-mark" aria-hidden="true"><LearningOrbitMark size={22} /></span>
      <span>SpaceX Agent Hub</span>
    </Link>
  );
}
