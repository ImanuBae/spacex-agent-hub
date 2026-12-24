import { useId, type ReactNode } from "react";
import Link from "next/link";
import { inter } from "../ui/fonts";
import LearningOrbitMark from "./LearningOrbitMark";
import RelayStream from "./RelayStream";
import "./landing.css";
import "./relay-landing.css";
import "./cosmic-landing.css";
import "./entry.css";

export default function LoginEntry({ heading, accent, description, title, footer, checking, children }: {
  heading: string;
  accent: string;
  description: string;
  title: string;
  footer: string;
  checking: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <div className={`ascend relay-6d cosmic-landing entry ${inter.variable}`}>
      <div className="cosmic-backdrop" aria-hidden="true">
        <svg viewBox="0 0 1440 960" fill="none" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="entryNebulaBlue" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.30" />
              <stop offset="55%" stopColor="#1D4ED8" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#060D1E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="entryNebulaGold" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FACC15" stopOpacity="0.16" />
              <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#060D1E" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="1020" cy="300" rx="540" ry="300" fill="url(#entryNebulaBlue)" />
          <ellipse cx="320" cy="520" rx="400" ry="220" fill="url(#entryNebulaGold)" />
          <circle cx="880" cy="440" r="340" stroke="rgba(96, 165, 250, 0.24)" strokeDasharray="6 8" strokeWidth="1.2" />
          <circle cx="880" cy="440" r="520" stroke="rgba(96, 165, 250, 0.16)" strokeWidth="1.2" />
          <ellipse cx="780" cy="450" rx="760" ry="250" transform="rotate(-12 780 450)" stroke="rgba(250, 204, 21, 0.14)" strokeWidth="1.1" />
        </svg>
      </div>
      <RelayStream variant="cosmic" />
      <header className="relay-shell relay-header">
        <Link href="/" className="relay-brand">
          <span className="cosmic-brand-badge" aria-hidden="true">
            <LearningOrbitMark size={24} />
          </span>
          <span>SpaceX Agent Hub</span>
        </Link>
        <Link href="/" className="relay-button relay-secondary entry-back">
          <span aria-hidden="true">←</span>Trang chủ
        </Link>
      </header>
      <main className="relay-shell relay-hero entry-main">
        <div className="relay-hero-copy">
          <h1>{heading}<br /><em className="cosmic-hero-em">{accent}</em></h1>
          <p>{description}</p>
        </div>
        <section className="relay-panel entry-form-panel" aria-labelledby={titleId}>
          <h2 id={titleId}>{title}</h2>
          {checking ? <p className="entry-help" role="status">Đang kiểm tra phiên đăng nhập…</p> : children}
        </section>
      </main>
      <footer className="entry-footer">{footer}</footer>
    </div>
  );
}
