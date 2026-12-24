"use client";

import { useEffect, useRef } from "react";
import "./relay-stream.css";

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
}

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

export default function RelayStream({
  ambient = false,
  variant = "cosmic",
}: {
  ambient?: boolean;
  variant?: "default" | "cosmic";
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const surface = canvas?.parentElement;
    if (!canvas || !surface) return;
    // Keep the translucent canvas in the DOM compositor so content can layer above it.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const cosmic = variant === "cosmic";
    const showField3D = cosmic && !ambient;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const strands = ambient ? 29 : 54;
    const steps = ambient ? 110 : 190;
    const particles = Array.from({ length: ambient ? 270 : 1400 }, (_, index) => {
      const glitter = index % 3 === 0;
      const alpha = (glitter ? 0.38 : 0.20) + Math.random() * (glitter ? 0.62 : 0.45);
      const tone = cosmic
        ? (index % 7 === 0 ? "250,204,21" : index % 5 === 0 ? "96,165,250" : index % 2 === 0 ? "255,255,255" : "191,219,254")
        : (index % 5 === 0 ? "92,225,211" : index % 2 === 0 ? "255,255,255" : "226,232,238");
      return {
        t: Math.random(),
        spread: (Math.random() - 0.5) * (glitter ? 260 : 380),
        size: glitter ? 0.7 + Math.random() * 1.9 : 0.5 + Math.random() * 1.2,
        speed: 0.00055 + Math.random() * 0.00075,
        color: `rgba(${tone},${alpha})`,
      };
    });
    const bokehSprites = showField3D
      ? {
          gold: makeGlowSprite(48, [[0, "rgba(250,204,21,0.9)"], [0.35, "rgba(250,204,21,0.3)"], [1, "rgba(250,204,21,0)"]]),
          blue: makeGlowSprite(48, [[0, "rgba(96,165,250,0.9)"], [0.35, "rgba(96,165,250,0.28)"], [1, "rgba(96,165,250,0)"]]),
          white: makeGlowSprite(48, [[0, "rgba(224,242,254,0.92)"], [0.35, "rgba(191,219,254,0.28)"], [1, "rgba(191,219,254,0)"]]),
        }
      : null;
    const particles3D = bokehSprites
      ? Array.from({ length: 220 }, (_, i) => ({
          x: (Math.random() - 0.5) * 2.1,
          y: Math.random(),
          z: 0.14 + Math.random() * 1.58,
          vz: 0.0007 + Math.random() * 0.0013,
          vx: (Math.random() - 0.5) * 0.00016,
          baseSize: 1.1 + Math.random() * 2.4,
          sprite: i % 5 === 0 ? bokehSprites.gold : i % 2 === 0 ? bokehSprites.blue : bokehSprites.white,
          fill: i % 5 === 0 ? "rgba(250,204,21,0.78)" : i % 2 === 0 ? "rgba(96,165,250,0.74)" : "rgba(224,242,254,0.72)",
          bokeh: i % 7 === 0,
        }))
      : [];
    let mouseNX = 0;
    let mouseNY = 0;
    let width = 0;
    let height = 0;
    let viewHeight = 0;
    let top = 0;
    let needsPaint = true;
    let request = 0;
    let time = 0;
    let last = 0;
    let visible = true;
    let contextLost = false;

    function point(t: number) {
      if (t < 0.34) {
        const part = t / 0.34;
        return {
          x: width * cubic(0.56, 0.24, 0.26, 0.84, part),
          y: cubic(-30, height * 0.10, height * 0.19, height * 0.34, part),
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
        x: width * cubic(0.78, 0.70, 0.28, 0.48, part),
        y: cubic(height * 0.72, height * 0.84, height * 0.92, height + 30, part),
      };
    }

    function frame(t: number) {
      const before = point(Math.max(0, t - 0.002));
      const after = point(Math.min(1, t + 0.002));
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const pinch = 0.92 * Math.sin(t * Math.PI * 0.86 + 0.12) ** 0.7;
      return { ...point(t), t, pinch, nx: -dy / length, ny: dx / length };
    }
    let frames: ReturnType<typeof frame>[] = [];

    function bloom(t: number, radius: number, stops: [number, string][]) {
      if (!ctx) return;
      const { x, y } = point(t);
      if (y + radius < top || y - radius > top + viewHeight) return;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, radius);
      for (const [stop, color] of stops) glow.addColorStop(stop, color);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function draw(now: number) {
      request = 0;
      if (!canvas || !surface || !ctx || !visible || document.hidden || contextLost || !frames.length) return;
      const animated = !preference.matches;
      if (animated) schedule();
      const elapsed = last ? now - last : 16.7;
      if (!needsPaint && elapsed < 28) return;
      needsPaint = false;
      last = now;
      const advance = animated ? Math.min(3, elapsed / 16.7) : 0;
      time += 0.022 * advance;

      const scaleX = canvas.width / width;
      const scaleY = canvas.height / viewHeight;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, -top * scaleY);
      ctx.clearRect(0, top, width, viewHeight);
      ctx.globalCompositeOperation = "lighter";
      if (cosmic) {
        bloom(0.14, 360, [[0, "#ffffffc7"], [0.16, "#3b82f685"], [0.45, "#2563eb33"], [1, "#1d4ed800"]]);
        bloom(0.30, 250, [[0, "#fef08a58"], [0.28, "#f59e0b30"], [0.60, "#3b82f614"], [1, "#1d4ed800"]]);
        bloom(0.64, 300, [[0, "#ffffff75"], [0.22, "#60a5fa5c"], [0.55, "#2563eb1e"], [1, "#1d4ed800"]]);
      } else {
        bloom(0.14, 360, [[0, "#ffffffc7"], [0.16, "#5ce1d37a"], [0.45, "#5ce1d32e"], [1, "#5ce1d300"]]);
        bloom(0.64, 300, [[0, "#ffffff75"], [0.22, "#5ce1d357"], [0.55, "#5ce1d31a"], [1, "#5ce1d300"]]);
      }

      // Include the widest strand offset so strokes can extend past the viewport.
      const start = Math.max(0, frames.findIndex(({ y }) => y >= top - 260) - 1);
      let end = start + 1;
      while (end < steps && frames[end].y <= top + viewHeight + 260) end++;

      ctx.beginPath();
      for (let j = start; j <= end; j++) ctx.lineTo(frames[j].x, frames[j].y);
      ctx.lineCap = "round";
      if (!ambient) ctx.lineJoin = "round";
      ctx.lineWidth = 280;
      ctx.strokeStyle = cosmic ? "rgba(37, 99, 235, 0.14)" : "#5ce1d31f";
      ctx.stroke();
      ctx.lineWidth = 120;
      ctx.strokeStyle = cosmic ? "rgba(224, 242, 254, 0.14)" : "#f4f7fa24";
      ctx.stroke();

      for (let i = 0; i < strands; i++) {
        const offset = i / (strands - 1) - 0.5;
        ctx.beginPath();
        for (let j = start; j <= end; j++) {
          const { x, y, nx, ny, t, pinch } = frames[j];
          const wave = Math.sin(t * 16 - time * 2.4 + i * 0.35) * 9 + Math.cos(t * 28 - time * 1.6 + i * 0.55) * 4;
          const distance = offset * 420 * (0.14 + pinch) + wave;
          ctx.lineTo(x + nx * distance, y + ny * distance);
        }
        const center = Math.abs(offset);
        const alpha = (1 - center * 1.32) * (i % 4 === 0 ? 0.6 : 0.28);
        const isGold = cosmic && i % 9 === 0 && center < 0.32;
        const tone = cosmic
          ? (center < 0.13 ? "255,255,255" : isGold ? "250,204,21" : i % 5 === 0 ? "96,165,250" : "219,234,254")
          : (center < 0.13 ? "255,255,255" : i % 5 === 0 ? "92,225,211" : "232,237,242");
        const boost = center < 0.13 ? 0.22 : isGold ? 0.18 : i % 5 === 0 ? 0.18 : 0;
        ctx.strokeStyle = `rgba(${tone},${Math.max(0.02, alpha + boost)})`;
        ctx.lineWidth = center < 0.13 ? (i % 3 === 0 ? 2.4 : 1.3) : i % 5 === 0 ? 1.4 : i % 7 === 0 ? 1.9 : 0.95;
        ctx.stroke();
      }

      for (let i = 0; i < 4; i++) {
        const head = (time * 0.085 + i / 4) % 1;
        const tail = Math.max(0, head - 0.12);
        ctx.beginPath();
        for (let sample = 0; sample <= 28; sample++) {
          const { x, y } = point(tail + (head - tail) * sample / 28);
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = cosmic
          ? (i % 2 === 0 ? "rgba(250, 204, 21, 0.85)" : "rgba(96, 165, 250, 0.88)")
          : "#5ce1d3d9";
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      particles.forEach((particle, i) => {
        particle.t = (particle.t + particle.speed * advance) % 1;
        const { t, spread, size, color } = particle;
        const step = t * steps;
        const index = Math.floor(step);
        const first = frames[index];
        if (first.y < top - 260 || first.y > top + viewHeight + 260) return;
        const second = frames[index + 1];
        const fraction = step - index;
        const offset = spread * (0.16 + first.pinch) + Math.sin(t * 24 - time * 2 + i) * 5;
        const x = first.x + (second.x - first.x) * fraction + first.nx * offset;
        const y = first.y + (second.y - first.y) * fraction + first.ny * offset;
        if (y + size < top || y - size > top + viewHeight) return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      });
      if (particles3D.length) {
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
          if (sy < top - 32 || sy > top + viewHeight + 32) continue;
          const sx = width * 0.5 + (p.x + mouseNX * 0.08 * (1.5 - p.z)) * width * 0.52 * persp;
          if (sx < -32 || sx > width + 32) continue;
          const size = p.baseSize * persp;
          if (p.bokeh && persp > 0.62) {
            const halo = size * 7.5;
            ctx.drawImage(p.sprite, sx - halo * 0.5, sy - halo * 0.5, halo, halo);
          } else {
            ctx.fillStyle = p.fill;
            ctx.fillRect(sx - size * 0.5, sy - size * 0.5, size, size);
          }
        }
      }
      if (!surface.hasAttribute("data-ready")) surface.dataset.ready = "";
    }

    function schedule() {
      if (!request && visible && !document.hidden) request = requestAnimationFrame(draw);
    }
    function updateView() {
      if (!surface) return;
      top = Math.max(0, Math.min(-surface.getBoundingClientRect().top, height - viewHeight));
      needsPaint = true;
      schedule();
    }
    function restart() {
      last = 0;
      updateView();
    }
    function showPoster() {
      contextLost = true;
      if (surface) delete surface.dataset.ready;
    }
    function restore() {
      contextLost = false;
      restart();
    }
    function resize() {
      if (!canvas || !surface) return;
      width = canvas.clientWidth;
      height = surface.clientHeight;
      viewHeight = canvas.clientHeight;
      if (!width || !height || !viewHeight) return;
      const pixelBudget = ambient ? 450_000 : 620_000;
      const ratio = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(pixelBudget / (width * viewHeight)), 4096 / Math.max(width, viewHeight));
      const pixelWidth = Math.max(1, Math.floor(width * ratio));
      const pixelHeight = Math.max(1, Math.floor(viewHeight * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      frames = Array.from({ length: steps + 1 }, (_, i) => frame(i / steps));
      restart();
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      mouseNX = event.clientX / Math.max(window.innerWidth, 1) - 0.5;
      mouseNY = event.clientY / Math.max(window.innerHeight, 1) - 0.5;
    }
    function onPointerLeave() {
      mouseNX = 0;
      mouseNY = 0;
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    observer.observe(surface);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) restart();
    });
    intersection.observe(surface);
    window.addEventListener("scroll", updateView, { passive: true });
    if (showField3D) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeave);
    }
    preference.addEventListener("change", restart);
    document.addEventListener("visibilitychange", restart);
    canvas.addEventListener("contextlost", showPoster);
    canvas.addEventListener("contextrestored", restore);
    resize();
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      intersection.disconnect();
      window.removeEventListener("scroll", updateView);
      if (showField3D) {
        window.removeEventListener("pointermove", onPointerMove);
        document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      }
      preference.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", restart);
      canvas.removeEventListener("contextlost", showPoster);
      canvas.removeEventListener("contextrestored", restore);
      delete surface.dataset.ready;
    };
  }, [ambient, variant]);

  const className = [
    "relay-stream-surface",
    variant === "cosmic" && "relay-stream-cosmic",
    ambient && "relay-stream-ambient",
  ].filter(Boolean).join(" ");

  return (
    <div className={className} aria-hidden="true">
      <canvas ref={ref} className="relay-stream" />
    </div>
  );
}
