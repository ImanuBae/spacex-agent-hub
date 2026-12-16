"use client";

import { useEffect, useRef, useState } from "react";
import CourseCover from "../khoa-hoc/CourseCover";
import RelayIcon from "./RelayIcon";

export type OrbitCourse = {
  code: string;
  label: string;
  name: string;
  level: string;
  meta: string;
  summary: string | null;
  price: string;
  icon: string;
};

export default function CourseOrbit({ courses }: { courses: OrbitCourse[] }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hovered = useRef<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const course = courses[selected];

  useEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;
    const cards = Array.from(stage.querySelectorAll<HTMLButtonElement>(".relay-orbit-card"));
    const rings = Array.from(stage.querySelectorAll<HTMLElement>(".relay-orbit-ring"));
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    let last = 0;
    let angle = 0.35;
    let targetX = 0;
    let targetY = 0;
    let steerX = 0;
    let steerY = 0;

    function position(now: number) {
      if (!frame || !stage) return;
      const elapsed = last ? Math.min(now - last, 34) : 0;
      last = now;
      const active = !motion.matches;
      steerX = active ? steerX + (targetX - steerX) * 0.07 : 0;
      steerY = active ? steerY + (targetY - steerY) * 0.07 : 0;
      if (active && !frame.hasAttribute("data-paused") && hovered.current === null && !stage.matches(":focus-within")) {
        angle += elapsed * (0.00027 + steerX * 0.00036);
      }
      frame.style.transform = active
        ? `perspective(1200px) rotateY(${-6 + steerX * 7.6}deg) rotateX(${3 - steerY * 11}deg)`
        : "";
      const width = stage.clientWidth;
      const radius = Math.min(210, width * 0.36, Math.max(32, width * 0.5 - 70));
      rings.forEach((ring, index) => {
        ring.style.transform = `rotateX(${68 + steerY * 14}deg) rotateZ(${steerX * (index ? -6 : 8)}deg)`;
      });
      cards.forEach((card, index) => {
        const theta = angle + index * Math.PI * 2 / cards.length;
        const sine = Math.sin(theta);
        const cosine = Math.cos(theta);
        const depth = (cosine + 1) / 2;
        const scale = 0.76 + depth * 0.30 + (hovered.current === index ? 0.08 : 0);
        card.style.zIndex = String(Math.round(10 + depth * 30));
        card.style.opacity = String(0.9 + depth * 0.1);
        const x = sine * radius;
        const y = cosine * (36 + steerY * 42) + Math.sin(theta * 2) * 4;
        const z = cosine * radius * 0.72;
        card.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, ${z}px) rotateY(${sine * 20}deg) scale(${scale})`;
      });
      if (!stage.hasAttribute("data-orbit-ready")) stage.dataset.orbitReady = "";
      if (active) request = requestAnimationFrame(position);
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      targetX = (event.clientX / window.innerWidth - 0.5) * 1.85;
      targetY = (event.clientY / window.innerHeight - 0.5) * 0.90;
    }
    function reset() {
      targetX = 0;
      targetY = 0;
    }
    function restart() {
      cancelAnimationFrame(request);
      last = 0;
      position(performance.now());
    }
    const resize = new ResizeObserver(() => { if (motion.matches) restart(); });
    resize.observe(stage);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    motion.addEventListener("change", restart);
    restart();
    return () => {
      cancelAnimationFrame(request);
      resize.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", reset);
      motion.removeEventListener("change", restart);
    };
  }, [courses.length]);

  return (
    <div className="relay-panel relay-orbit" ref={frameRef} data-paused={paused || undefined}>
      <div className="relay-orbit-head relay-label">
        <div><strong>Không gian 3D · SpaceX Hub</strong><span className="relay-muted">{courses.length} khóa học · Xoay theo chuột</span></div>
        <span className="relay-chip relay-accent"><i aria-hidden="true" />TP.HCM</span>
      </div>
      <div className="relay-orbit-stage" ref={stageRef} id="relay-orbit-stage" role="group" aria-label="Vòng khóa học 3D">
        <div className="relay-orbit-ring" aria-hidden="true" />
        <div className="relay-orbit-ring" aria-hidden="true" />
        <div className="relay-orbit-core" aria-hidden="true">
          <RelayIcon name="change_history" filled />
          <strong>SpaceX</strong>
          <span className="relay-label relay-accent">3D Hub</span>
        </div>
        {courses.map(({ code, name, label }, index) => (
          <button
            className="relay-orbit-card"
            type="button"
            aria-label={name}
            aria-pressed={selected === index}
            key={code}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") {
                hovered.current = index;
                setSelected(index);
              }
            }}
            onPointerLeave={() => { if (hovered.current === index) hovered.current = null; }}
            onFocus={() => setSelected(index)}
            onClick={() => setSelected(index)}
          >
            <CourseCover code={code} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="relay-orbit-detail">
        <div className="relay-orbit-info" aria-live="polite" aria-atomic="true">
          <div className="relay-orbit-detail-icon"><RelayIcon name={course.icon} /></div>
          <div>
            <div className="relay-orbit-meta relay-label"><span className="relay-accent">{course.level}</span><span>{course.meta}</span></div>
            <h2>{course.name}</h2>
            {course.summary && <p>{course.summary}</p>}
          </div>
        </div>
        <div className="relay-orbit-actions">
          <span className="relay-label relay-accent">{course.price}</span>
          <a className="relay-button relay-primary relay-compact" href="#roadmap">
            Xem lộ trình <RelayIcon name="north_east" />
          </a>
        </div>
      </div>
      <div className="relay-orbit-foot relay-label">
        <span className="relay-muted"><span className="relay-orbit-instruction">Rê chuột để xoay vòng 3D · </span>Chọn thẻ để xem chi tiết</span>
        <button type="button" aria-controls="relay-orbit-stage" onClick={() => setPaused(!paused)}>
          {paused ? "Tiếp tục xoay 3D" : "Tạm dừng xoay"}
        </button>
      </div>
    </div>
  );
}
