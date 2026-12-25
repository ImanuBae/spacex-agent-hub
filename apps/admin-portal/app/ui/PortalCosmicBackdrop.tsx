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

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

type Frame = { x: number; y: number; t: number; pinch: number; nx: number; ny: number };

export default function PortalCosmicBackdrop({ variant }: { variant: "student" | "admin" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const streamCanvas = canvasRef.current;
    const sSurface = streamCanvas?.parentElement;
    if (!streamCanvas || !sSurface) return;

    let sCtx: CanvasRenderingContext2D | null = null;
    try {
      sCtx = streamCanvas.getContext("2d", { alpha: true });
    } catch {
      return;
    }
    if (!sCtx) return;

    const isDesktop = window.innerWidth >= 768;
    const fallbackW = isDesktop ? 1440 : 390;
    const fallbackH = variant === "student" ? (isDesktop ? 2430 : 3165) : (isDesktop ? 1879 : 1679);
    const streamStrands = isDesktop ? 29 : 18;
    const streamSteps = isDesktop ? 110 : 76;
    const streamParticlesCount = isDesktop ? 270 : 130;
    const particles3DCount = isDesktop ? 220 : 110;
    const pixelBudget = isDesktop ? 450000 : 240000;
    const seed = variant === "student"
      ? (isDesktop ? 202612241 : 202612242)
      : (isDesktop ? 202612243 : 202612244);

    const motionQuery = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    const prefersReduced = () => Boolean(motionQuery?.matches);

    const bokehSprites = {
      gold: makeGlowSprite(48, [[0, "rgba(250,204,21,0.9)"], [0.35, "rgba(250,204,21,0.3)"], [1, "rgba(250,204,21,0)"]]),
      blue: makeGlowSprite(48, [[0, "rgba(96,165,250,0.9)"], [0.35, "rgba(96,165,250,0.28)"], [1, "rgba(96,165,250,0)"]]),
      white: makeGlowSprite(48, [[0, "rgba(224,242,254,0.92)"], [0.35, "rgba(191,219,254,0.28)"], [1, "rgba(191,219,254,0)"]]),
    };

    const rng = mulberry32(seed);
    const particles = Array.from({ length: streamParticlesCount }, (_, index) => {
      const glitter = index % 3 === 0;
      const alpha = (glitter ? 0.38 : 0.2) + rng() * (glitter ? 0.62 : 0.45);
      const tone = index % 7 === 0 ? "250,204,21" : index % 5 === 0 ? "96,165,250" : index % 2 === 0 ? "255,255,255" : "191,219,254";
      return {
        t: rng(),
        spread: (rng() - 0.5) * (glitter ? 260 : 380),
        size: glitter ? 0.7 + rng() * 1.9 : 0.5 + rng() * 1.2,
        speed: 0.00055 + rng() * 0.00075,
        color: `rgba(${tone},${alpha.toFixed(3)})`,
      };
    });

    const particles3D = Array.from({ length: particles3DCount }, (_, i) => ({
      x: (rng() - 0.5) * 2.1,
      y: rng(),
      z: 0.14 + rng() * 1.58,
      vz: 0.0007 + rng() * 0.0013,
      vx: (rng() - 0.5) * 0.00016,
      baseSize: (isDesktop ? 1.15 : 1.0) + rng() * (isDesktop ? 2.4 : 1.8),
      sprite: i % 5 === 0 ? bokehSprites.gold : i % 2 === 0 ? bokehSprites.blue : bokehSprites.white,
      fill: i % 5 === 0 ? "rgba(250,204,21,0.78)" : i % 2 === 0 ? "rgba(96,165,250,0.74)" : "rgba(224,242,254,0.72)",
      bokeh: i % 7 === 0,
    }));

    let width = fallbackW;
    let height = fallbackH;
    let frames: Frame[] = [];
    let time = 1.65;
    let last = 0;
    let raf = 0;
    let mouseNX = 0;
    let mouseNY = 0;
    let disposed = false;

    const point = (t: number) => {
      if (t < 0.34) {
        const part = t / 0.34;
        return {
          x: width * cubic(0.56, 0.24, 0.26, 0.84, part),
          y: cubic(-30, height * 0.1, height * 0.19, height * 0.34, part),
        };
      }
      if (t < 0.72) {
        const part = (t - 0.34) / 0.38;
        return {
          x: width * cubic(0.84, 0.22, 0.82, 0.78, part),
          y: height * cubic(0.34, 0.45, 0.57, 0.72, part),
        };
      }
      const part = (t - 0.72) / 0.28;
      return {
        x: width * cubic(0.78, 0.7, 0.28, 0.48, part),
        y: cubic(height * 0.72, height * 0.84, height * 0.92, height + 30, part),
      };
    };

    const makeFrame = (t: number): Frame => {
      const before = point(Math.max(0, t - 0.002));
      const after = point(Math.min(1, t + 0.002));
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const pinch = 0.92 * Math.pow(Math.sin(t * Math.PI * 0.86 + 0.12), 0.7);
      const p = point(t);
      return { x: p.x, y: p.y, t, pinch, nx: -dy / length, ny: dx / length };
    };

    const bloom = (ctx: CanvasRenderingContext2D, t: number, radius: number, stops: readonly (readonly [number, string])[]) => {
      const p = point(t);
      const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, radius);
      for (const [stop, color] of stops) glow.addColorStop(stop, color);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    const resizeStream = () => {
      width = sSurface.clientWidth || fallbackW;
      height = Math.max(sSurface.clientHeight || 0, document.documentElement.scrollHeight || 0, fallbackH);
      const ratio = Math.min(
        window.devicePixelRatio || 1,
        1.5,
        Math.sqrt(pixelBudget / Math.max(1, width * height)),
        4096 / Math.max(width, height, 1),
      );
      const pw = Math.max(1, Math.floor(width * ratio));
      const ph = Math.max(1, Math.floor(height * ratio));
      if (streamCanvas.width !== pw) streamCanvas.width = pw;
      if (streamCanvas.height !== ph) streamCanvas.height = ph;
      frames = Array.from({ length: streamSteps + 1 }, (_, i) => makeFrame(i / streamSteps));
    };

    const drawStream = (advance: number) => {
      if (!frames.length || !sCtx) return;
      time += 0.022 * advance;

      const scaleX = streamCanvas.width / width;
      const scaleY = streamCanvas.height / height;
      sCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      sCtx.clearRect(0, 0, width, height);
      sCtx.globalCompositeOperation = "lighter";

      const rScale = isDesktop ? 1 : 0.62;
      bloom(sCtx, 0.14, 360 * rScale, [[0, "#ffffffc7"], [0.16, "#3b82f685"], [0.45, "#2563eb33"], [1, "#1d4ed800"]]);
      bloom(sCtx, 0.3, 250 * rScale, [[0, "#fef08a58"], [0.28, "#f59e0b30"], [0.6, "#3b82f614"], [1, "#1d4ed800"]]);
      bloom(sCtx, 0.64, 300 * rScale, [[0, "#ffffff75"], [0.22, "#60a5fa5c"], [0.55, "#2563eb1e"], [1, "#1d4ed800"]]);

      sCtx.beginPath();
      for (let j = 0; j <= streamSteps; j++) sCtx.lineTo(frames[j].x, frames[j].y);
      sCtx.lineCap = "round";
      sCtx.lineWidth = isDesktop ? 280 : 180;
      sCtx.strokeStyle = "rgba(37, 99, 235, 0.14)";
      sCtx.stroke();
      sCtx.lineWidth = isDesktop ? 120 : 80;
      sCtx.strokeStyle = "rgba(224, 242, 254, 0.14)";
      sCtx.stroke();

      for (let i = 0; i < streamStrands; i++) {
        const offset = i / (streamStrands - 1) - 0.5;
        sCtx.beginPath();
        for (let j = 0; j <= streamSteps; j++) {
          const f = frames[j];
          const wave = Math.sin(f.t * 16 - time * 2.4 + i * 0.35) * 9 + Math.cos(f.t * 28 - time * 1.6 + i * 0.55) * 4;
          const distance = offset * (isDesktop ? 420 : 250) * (0.14 + f.pinch) + wave;
          sCtx.lineTo(f.x + f.nx * distance, f.y + f.ny * distance);
        }
        const center = Math.abs(offset);
        const alpha = (1 - center * 1.32) * (i % 4 === 0 ? 0.6 : 0.28);
        const isGold = i % 9 === 0 && center < 0.32;
        const tone = center < 0.13 ? "255,255,255" : isGold ? "250,204,21" : i % 5 === 0 ? "96,165,250" : "219,234,254";
        const boost = center < 0.13 ? 0.22 : isGold ? 0.18 : i % 5 === 0 ? 0.18 : 0;
        sCtx.strokeStyle = `rgba(${tone},${Math.max(0.02, alpha + boost).toFixed(3)})`;
        sCtx.lineWidth = center < 0.13 ? (i % 3 === 0 ? 2.4 : 1.3) : i % 5 === 0 ? 1.4 : i % 7 === 0 ? 1.9 : 0.95;
        sCtx.stroke();
      }

      for (let i = 0; i < 4; i++) {
        const head = (time * 0.085 + i / 4) % 1;
        const tail = Math.max(0, head - 0.12);
        sCtx.beginPath();
        for (let sample = 0; sample <= 24; sample++) {
          const p = point(tail + ((head - tail) * sample) / 24);
          sCtx.lineTo(p.x, p.y);
        }
        sCtx.strokeStyle = i % 2 === 0 ? "rgba(250, 204, 21, 0.85)" : "rgba(96, 165, 250, 0.88)";
        sCtx.lineWidth = isDesktop ? 4 : 3;
        sCtx.stroke();
      }

      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        if (advance) pt.t = (pt.t + pt.speed * advance) % 1;
        const stepPos = pt.t * streamSteps;
        const idx = Math.floor(stepPos);
        const first = frames[idx];
        const second = frames[Math.min(streamSteps, idx + 1)];
        const frac = stepPos - idx;
        const off = pt.spread * (0.16 + first.pinch) + Math.sin(pt.t * 24 - time * 2 + i) * 5;
        const px = first.x + (second.x - first.x) * frac + first.nx * off;
        const py = first.y + (second.y - first.y) * frac + first.ny * off;
        sCtx.fillStyle = pt.color;
        sCtx.fillRect(px - pt.size * 0.5, py - pt.size * 0.5, pt.size, pt.size);
      }

      // 3D perspective starfield + bokeh glow sprites
      for (let i = 0; i < particles3D.length; i++) {
        const p = particles3D[i];
        if (advance) {
          p.z -= p.vz * advance;
          p.x += p.vx * advance;
          if (p.z < 0.14) {
            p.z = 1.72;
            p.x = Math.sin(i * 12.9898 + time) * 0.95;
          }
        }
        const persp = 0.72 / (p.z + 0.25);
        const sy = p.y * height + mouseNY * 24 * persp;
        if (sy < -32 || sy > height + 32) continue;
        const sx = width * 0.5 + (p.x + mouseNX * 0.08 * (1.5 - p.z)) * width * 0.52 * persp;
        if (sx < -32 || sx > width + 32) continue;
        const size = p.baseSize * persp;
        if (p.bokeh && persp > 0.62) {
          const halo = size * 7.5;
          sCtx.drawImage(p.sprite, sx - halo * 0.5, sy - halo * 0.5, halo, halo);
        } else {
          sCtx.fillStyle = p.fill;
          sCtx.fillRect(sx - size * 0.5, sy - size * 0.5, size, size);
        }
      }
    };

    const streamLoop = (now: number) => {
      raf = 0;
      if (disposed || prefersReduced() || document.hidden) return;
      raf = requestAnimationFrame(streamLoop);
      if (!last) {
        last = now;
        drawStream(1);
        return;
      }
      const elapsed = now - last;
      if (elapsed < 28) return;
      last = now;
      drawStream(Math.min(3, elapsed / 16.7));
    };

    const startStream = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
      drawStream(0);
      if (!disposed && !prefersReduced() && !document.hidden) {
        raf = requestAnimationFrame(streamLoop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mouseNX = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
      mouseNY = e.clientY / Math.max(window.innerHeight, 1) - 0.5;
    };
    const onPointerLeave = () => {
      mouseNX = 0;
      mouseNY = 0;
    };
    const onResize = () => {
      resizeStream();
      drawStream(0);
    };

    if (isDesktop) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeave);
    }

    resizeStream();
    drawStream(0);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(onResize);
      observer.observe(sSurface);
    }
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", startStream);
    motionQuery?.addEventListener?.("change", startStream);
    if (!prefersReduced() && !document.hidden) {
      raf = requestAnimationFrame(streamLoop);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      if (isDesktop) {
        window.removeEventListener("pointermove", onPointerMove);
        document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      }
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", startStream);
      motionQuery?.removeEventListener?.("change", startStream);
    };
  }, [variant]);

  return (
    <div className="portal-cosmic-backdrop" data-portal-backdrop={variant} aria-hidden="true">
      <canvas ref={canvasRef} className="portal-relay-stream" data-portal-stream={variant} />
    </div>
  );
}
