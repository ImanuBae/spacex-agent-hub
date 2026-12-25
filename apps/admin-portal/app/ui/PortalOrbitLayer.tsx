"use client";

import { useEffect, useRef } from "react";
import "./portal-cosmic-motion.css";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGlowSprite(size: number, stops: readonly (readonly [number, string])[]) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  let gctx: CanvasRenderingContext2D | null = null;
  try {
    gctx = c.getContext("2d");
  } catch {
    return c;
  }
  if (gctx) {
    const h = size * 0.5;
    const g = gctx.createRadialGradient(h, h, 0, h, h, h);
    for (const [stop, color] of stops) g.addColorStop(stop, color);
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, size, size);
  }
  return c;
}

export default function PortalOrbitLayer({ variant }: { variant: "student" | "admin" }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const orbitHost = hostRef.current;
    const orbitCanvas = canvasRef.current;
    if (!orbitHost || !orbitCanvas) return;

    let pCtx: CanvasRenderingContext2D | null = null;
    try {
      pCtx = orbitCanvas.getContext("2d", { alpha: true });
    } catch {
      return;
    }
    if (!pCtx) return;

    const isDesktop = window.innerWidth >= 768;
    const orbitMotesCount = isDesktop ? 180 : 90;
    const orbitRadiusScale = isDesktop ? 1.0 : 0.62;
    const orbitCx = variant === "student" ? 0.78 : 0.8;
    const orbitCy = variant === "student" ? (isDesktop ? 0.5 : 0.3) : (isDesktop ? 0.44 : 0.36);
    const seed = (variant === "student"
      ? (isDesktop ? 202612241 : 202612242)
      : (isDesktop ? 202612243 : 202612244)) + 990042;

    const motionQuery = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    const prefersReduced = () => Boolean(motionQuery?.matches);

    const coreAuraSprite = makeGlowSprite(192, [
      [0, "rgba(96,165,250,0.36)"],
      [0.42, "rgba(37,99,235,0.15)"],
      [0.76, "rgba(250,204,21,0.06)"],
      [1, "rgba(6,13,30,0)"],
    ]);
    const bokehSprites = {
      gold: makeGlowSprite(48, [[0, "rgba(250,204,21,0.9)"], [0.35, "rgba(250,204,21,0.3)"], [1, "rgba(250,204,21,0)"]]),
      blue: makeGlowSprite(48, [[0, "rgba(96,165,250,0.9)"], [0.35, "rgba(96,165,250,0.28)"], [1, "rgba(96,165,250,0)"]]),
      white: makeGlowSprite(48, [[0, "rgba(224,242,254,0.92)"], [0.35, "rgba(191,219,254,0.28)"], [1, "rgba(191,219,254,0)"]]),
    };

    const pRng = mulberry32(seed);
    const orbitMotes = Array.from({ length: orbitMotesCount }, (_, i) => {
      const ringBand = i < Math.round(orbitMotesCount * (2 / 3));
      return {
        theta: pRng() * Math.PI * 2,
        radius: (ringBand ? 105 + pRng() * 145 : 40 + pRng() * 205) * orbitRadiusScale,
        yOff: (ringBand ? (pRng() - 0.5) * 26 : (pRng() - 0.5) * 175) * orbitRadiusScale,
        speed: (0.00045 + pRng() * 0.00085) * (i % 5 === 0 ? -0.7 : 1),
        size: (isDesktop ? 1.2 : 1.05) + pRng() * (isDesktop ? 2.1 : 1.6),
        fill: i % 4 === 0 ? "rgba(250,204,21,0.85)" : i % 2 === 0 ? "rgba(96,165,250,0.82)" : "rgba(224,242,254,0.85)",
        sprite: i % 4 === 0 ? bokehSprites.gold : i % 2 === 0 ? bokehSprites.blue : bokehSprites.white,
        glow: i % 9 === 0,
      };
    });

    let stageW = 0;
    let stageH = 0;
    let lastOrbitP = 0;
    let lastT = 0;
    let angle = 0.42;
    let orbitVisible = true;
    let orbitRaf = 0;
    let disposed = false;

    const resizeOrbit = () => {
      stageW = orbitHost.clientWidth || (isDesktop ? 820 : 356);
      stageH = orbitHost.clientHeight || (isDesktop ? 320 : 240);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      orbitCanvas.width = Math.max(1, Math.floor(stageW * dpr));
      orbitCanvas.height = Math.max(1, Math.floor(stageH * dpr));
      pCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawOrbitParticles = (now: number, elapsed: number, force: boolean) => {
      if (!stageW || !stageH || !pCtx) return;
      if (!force && now - lastOrbitP < 33) return;
      lastOrbitP = now;
      const cx = stageW * orbitCx;
      const cy = stageH * orbitCy;
      pCtx.clearRect(0, 0, stageW, stageH);
      pCtx.globalCompositeOperation = "lighter";
      const auraSize = isDesktop ? 350 : 230;
      pCtx.drawImage(coreAuraSprite, cx - auraSize * 0.5, cy - auraSize * 0.5, auraSize, auraSize);

      const tiltFactor = 0.34;
      const stepMs = Math.min(48, elapsed);
      for (let i = 0; i < orbitMotes.length; i++) {
        const m = orbitMotes[i];
        if (!prefersReduced() && !force) m.theta += m.speed * stepMs;
        const ang = m.theta + angle * 0.35;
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
    };

    const orbitLoop = (now: number) => {
      orbitRaf = 0;
      if (disposed || !orbitVisible || prefersReduced() || document.hidden) return;
      const elapsed = lastT ? Math.min(now - lastT, 48) : 16.7;
      lastT = now;
      angle += elapsed * 0.00027;
      drawOrbitParticles(now, elapsed, false);
      orbitRaf = requestAnimationFrame(orbitLoop);
    };

    const syncOrbitLoop = () => {
      cancelAnimationFrame(orbitRaf);
      orbitRaf = 0;
      lastT = 0;
      drawOrbitParticles(performance.now(), 0, true);
      if (!disposed && orbitVisible && !prefersReduced() && !document.hidden) {
        orbitRaf = requestAnimationFrame(orbitLoop);
      }
    };

    resizeOrbit();
    drawOrbitParticles(performance.now(), 0, true);

    const onResize = () => {
      resizeOrbit();
      drawOrbitParticles(performance.now(), 0, true);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(orbitHost);
    } else {
      window.addEventListener("resize", onResize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(([entry]) => {
        orbitVisible = entry.isIntersecting;
        syncOrbitLoop();
      });
      intersectionObserver.observe(orbitHost);
    }

    document.addEventListener("visibilitychange", syncOrbitLoop);
    motionQuery?.addEventListener?.("change", syncOrbitLoop);
    if (orbitVisible && !prefersReduced() && !document.hidden) {
      orbitRaf = requestAnimationFrame(orbitLoop);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(orbitRaf);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (!resizeObserver) window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", syncOrbitLoop);
      motionQuery?.removeEventListener?.("change", syncOrbitLoop);
    };
  }, [variant]);

  return (
    <div ref={hostRef} className={`portal-orbit-layer${variant === "admin" ? " is-admin-orbit" : ""}`} aria-hidden="true">
      <div className="portal-orbit-ring" />
      <div className="portal-orbit-ring is-inner" />
      <canvas ref={canvasRef} className="portal-orbit-particles" data-portal-orbit={variant} />
    </div>
  );
}
