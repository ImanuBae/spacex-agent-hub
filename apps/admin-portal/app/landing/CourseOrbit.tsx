"use client";

import type { PublicOffer } from "@spacex/contracts";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import CourseCover from "../khoa-hoc/CourseCover";
import CoursePreview from "./CoursePreview";
import RelayIcon from "./RelayIcon";
import LearningOrbitMark from "./LearningOrbitMark";

function makeGlowSprite(size: number, stops: [number, string][]) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const gctx = c.getContext("2d");
  if (gctx) {
    const h = size * 0.5;
    const g = gctx.createRadialGradient(h, h, 0, h, h, h);
    for (const [stop, color] of stops) g.addColorStop(stop, color);
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, size, size);
  }
  return c;
}

export default function CourseOrbit({ courses }: { courses: { offers: PublicOffer[]; label: string }[] }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const particlesRef = useRef<HTMLCanvasElement>(null);
  const angle = useRef(-Math.PI * 2 / courses.length);
  const redraw = useRef<() => void>(null);
  const gesture = useRef<{ id: number; x: number; angle: number } | null>(null);
  const dragged = useRef(false);
  const hovered = useRef<number | null>(null);
  const [selected, setSelected] = useState<PublicOffer[] | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    const stage = stageRef.current;
    if (!frame || !stage) return;
    const cards = stage.querySelectorAll<HTMLButtonElement>(".relay-orbit-card");
    const rings = stage.querySelectorAll<HTMLElement>(".relay-orbit-ring");
    const particlesCanvas = particlesRef.current;
    const pCtx = particlesCanvas ? particlesCanvas.getContext("2d", { alpha: true }) : null;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const coreAuraSprite = pCtx
      ? makeGlowSprite(192, [
          [0, "rgba(96,165,250,0.36)"],
          [0.42, "rgba(37,99,235,0.15)"],
          [0.76, "rgba(250,204,21,0.06)"],
          [1, "rgba(6,13,30,0)"],
        ])
      : null;
    const bokehSprites = pCtx
      ? {
          gold: makeGlowSprite(48, [[0, "rgba(250,204,21,0.9)"], [0.35, "rgba(250,204,21,0.3)"], [1, "rgba(250,204,21,0)"]]),
          blue: makeGlowSprite(48, [[0, "rgba(96,165,250,0.9)"], [0.35, "rgba(96,165,250,0.28)"], [1, "rgba(96,165,250,0)"]]),
          white: makeGlowSprite(48, [[0, "rgba(224,242,254,0.92)"], [0.35, "rgba(191,219,254,0.28)"], [1, "rgba(191,219,254,0)"]]),
        }
      : null;
    const orbitMotes = bokehSprites
      ? Array.from({ length: 180 }, (_, i) => {
          const ringBand = i < 120;
          return {
            theta: Math.random() * Math.PI * 2,
            radius: ringBand ? 105 + Math.random() * 145 : 40 + Math.random() * 205,
            yOff: ringBand ? (Math.random() - 0.5) * 26 : (Math.random() - 0.5) * 175,
            speed: (0.00045 + Math.random() * 0.00085) * (i % 5 === 0 ? -0.7 : 1),
            size: 1.1 + Math.random() * 2.1,
            fill: i % 4 === 0 ? "rgba(250,204,21,0.85)" : i % 2 === 0 ? "rgba(96,165,250,0.82)" : "rgba(224,242,254,0.85)",
            sprite: i % 4 === 0 ? bokehSprites.gold : i % 2 === 0 ? bokehSprites.blue : bokehSprites.white,
            glow: i % 9 === 0,
          };
        })
      : [];
    let visible = false;
    let request = 0;
    let last = 0;
    let lastOrbitP = 0;
    let stageW = 0;
    let stageH = 0;
    let radius = 0;
    let targetX = 0;
    let targetY = 0;
    let steerX = 0;
    let steerY = 0;

    function resizeOrbitCanvas() {
      if (!particlesCanvas || !pCtx || !stage) return;
      stageW = stage.clientWidth;
      stageH = stage.clientHeight;
      if (!stageW || !stageH) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      particlesCanvas.width = Math.max(1, Math.floor(stageW * dpr));
      particlesCanvas.height = Math.max(1, Math.floor(stageH * dpr));
      pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawOrbitParticles(now: number, elapsed: number, force: boolean) {
      if (!particlesCanvas || !pCtx || !coreAuraSprite || !stageW || !stageH) return;
      if (!force && now - lastOrbitP < 33) return;
      lastOrbitP = now;
      const cx = stageW * 0.5;
      const cy = stageH * 0.5;
      pCtx.clearRect(0, 0, stageW, stageH);
      pCtx.globalCompositeOperation = "lighter";
      pCtx.drawImage(coreAuraSprite, cx - 175, cy - 175, 350, 350);

      const tiltFactor = 0.34 + steerY * 0.14;
      const stepMs = Math.min(48, elapsed);
      for (let i = 0; i < orbitMotes.length; i++) {
        const m = orbitMotes[i];
        if (!motion.matches && !force) m.theta += m.speed * stepMs;
        const ang = m.theta + angle.current * 0.35;
        const x3 = Math.sin(ang) * m.radius;
        const z3 = Math.cos(ang) * m.radius;
        const y3 = z3 * tiltFactor + m.yOff;
        const scale = 560 / (560 - z3 * 0.8);
        const sx = cx + x3 * scale;
        const sy = cy + y3 * scale;
        const s = m.size * scale;
        if (m.glow && z3 > 10) {
          const hs = s * 6.5;
          pCtx.drawImage(m.sprite, sx - hs * 0.5, sy - hs * 0.5, hs, hs);
        } else {
          pCtx.fillStyle = m.fill;
          pCtx.fillRect(sx - s * 0.5, sy - s * 0.5, s, s);
        }
      }
    }

    function position() {
      if (!frame) return;
      frame.style.transform = motion.matches
        ? ""
        : `perspective(1200px) rotateY(${-6 + steerX * 7.6}deg) rotateX(${3 - steerY * 11}deg)`;
      rings.forEach((ring, index) => {
        ring.style.transform = `rotateX(${68 + steerY * 14}deg) rotateZ(${steerX * (index ? -6 : 8)}deg)`;
      });
      cards.forEach((card, index) => {
        const theta = angle.current + index * Math.PI * 2 / cards.length;
        const sine = Math.sin(theta);
        const cosine = Math.cos(theta);
        const depth = (cosine + 1) / 2;
        const scale = 0.76 + depth * 0.30 + (hovered.current === index && !motion.matches ? 0.08 : 0);
        const y = cosine * (42 + steerY * 42) + Math.sin(theta * 2) * 4;
        card.style.zIndex = String(Math.round(10 + depth * 30));
        card.style.transform = `translate(-50%, -50%) translate3d(${sine * radius}px, ${y}px, ${cosine * radius * 0.72}px) rotateY(${sine * 20}deg) scale(${scale})`;
      });
    }

    function animate(now: number) {
      if (motion.matches) {
        updateMotion();
        return;
      }
      const elapsed = last ? Math.min(now - last, 34) : 0;
      last = now;
      steerX += (targetX - steerX) * 0.07;
      steerY += (targetY - steerY) * 0.07;
      if (frame && !gesture.current && hovered.current === null && !frame.matches(":has(:focus-visible, dialog[open])")) {
        angle.current += elapsed * 0.00027;
      }
      position();
      drawOrbitParticles(now, elapsed, false);
      request = requestAnimationFrame(animate);
    }

    function updateMotion() {
      cancelAnimationFrame(request);
      last = 0;
      if (motion.matches) {
        steerX = 0;
        steerY = 0;
      }
      position();
      drawOrbitParticles(performance.now(), 0, true);
      if (visible && !motion.matches) request = requestAnimationFrame(animate);
    }

    function move(event: globalThis.PointerEvent) {
      if (event.pointerType !== "mouse") return;
      targetX = (event.clientX / window.innerWidth - 0.5) * 1.85;
      targetY = (event.clientY / window.innerHeight - 0.5) * 0.9;
    }

    function reset() {
      targetX = 0;
      targetY = 0;
    }

    function measure() {
      if (!stage) return;
      const width = stage.clientWidth;
      radius = Math.min(210, width * 0.36, Math.max(32, width * 0.5 - 70));
      resizeOrbitCanvas();
      position();
      drawOrbitParticles(performance.now(), 0, true);
    }

    redraw.current = () => {
      position();
      drawOrbitParticles(performance.now(), 0, true);
    };
    stage.dataset.orbitReady = "";
    measure();
    const resize = new ResizeObserver(measure);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateMotion();
    });
    resize.observe(stage);
    intersection.observe(frame);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    motion.addEventListener("change", updateMotion);

    return () => {
      redraw.current = null;
      cancelAnimationFrame(request);
      resize.disconnect();
      intersection.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", reset);
      motion.removeEventListener("change", updateMotion);
    };
  }, [courses]);

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    gesture.current = null;
    delete event.currentTarget.dataset.dragging;
  }

  return (
    <div className="relay-panel relay-orbit" ref={frameRef}>
      <div className="relay-orbit-head relay-label">
        <div>
          <strong>Không gian 3D · SpaceX Hub</strong>
          <span className="relay-muted">{courses.length} khóa học<span className="relay-orbit-desktop-hint"> · Xoay theo chuột</span></span>
        </div>
        <span className="relay-chip relay-accent"><i aria-hidden="true" />TP.HCM</span>
      </div>
      <div className="relay-orbit-stage" ref={stageRef} id="relay-orbit-stage" role="group" aria-label="Vòng khóa học 3D"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          dragged.current = false;
          gesture.current = { id: event.pointerId, x: event.clientX, angle: angle.current };
        }}
        onPointerMove={event => {
          const start = gesture.current;
          if (start?.id !== event.pointerId) return;
          const delta = event.clientX - start.x;
          if (!dragged.current) {
            if (Math.abs(delta) < 6) return;
            dragged.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.dataset.dragging = "";
          }
          angle.current = start.angle + delta * Math.PI / event.currentTarget.clientWidth;
          redraw.current?.();
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={event => {
          // Touch first captures the child card, then transfers capture to the stage.
          if (event.target === event.currentTarget) endDrag(event);
        }}
        onPointerLeave={event => {
          if (event.pointerType === "mouse" && !event.currentTarget.hasPointerCapture(event.pointerId)) endDrag(event);
        }}
        onDragStart={event => event.preventDefault()}
      >
        <div className="relay-orbit-ring" aria-hidden="true" />
        <div className="relay-orbit-ring" aria-hidden="true" />
        <canvas ref={particlesRef} className="relay-orbit-particles" aria-hidden="true" />
        <div className="relay-orbit-core" aria-hidden="true">
          <LearningOrbitMark size={32} />
          <strong>SpaceX</strong>
          <span className="relay-label relay-accent">3D Hub</span>
        </div>
        {courses.map(({ offers, label }, index) => (
          <button
            className="relay-orbit-card"
            type="button"
            aria-label={offers[0].courseName}
            aria-haspopup="dialog"
            key={offers[0].courseCode}
            onPointerEnter={event => {
              if (event.pointerType === "mouse") hovered.current = index;
            }}
            onPointerLeave={() => {
              if (hovered.current === index) hovered.current = null;
            }}
            onMouseDown={event => { if (event.button === 0) event.preventDefault(); }}
            onFocus={event => {
              if (!event.currentTarget.matches(":focus-visible")) return;
              angle.current = -index * Math.PI * 2 / courses.length;
              redraw.current?.();
            }}
            onClick={event => {
              if (dragged.current && event.detail > 0) return;
              event.currentTarget.focus({ preventScroll: true });
              setSelected(offers);
            }}
          >
            <CourseCover code={offers[0].courseCode} sizes="(max-width: 639px) 78px, 108px" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <CoursePreview offers={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
