"use client";

import { useEffect, useRef } from "react";
import "./relay-stream.css";

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
}

export default function RelayStream({ ambient = false }: { ambient?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.dataset.fallback = "";
      return;
    }

    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const strands = ambient ? 29 : 54;
    const steps = ambient ? 110 : 190;
    const particles = Array.from({ length: ambient ? 270 : 1400 }, (_, index) => {
      const glitter = index % 3 === 0;
      return {
        t: Math.random(),
        spread: (Math.random() - 0.5) * (glitter ? 260 : 380),
        size: glitter ? 0.7 + Math.random() * 1.9 : 0.5 + Math.random() * 1.2,
        alpha: (glitter ? 0.38 : 0.20) + Math.random() * (glitter ? 0.62 : 0.45),
        speed: 0.00055 + Math.random() * 0.00075,
        tone: index % 5 === 0 ? "92,225,211" : index % 2 === 0 ? "255,255,255" : "226,232,238",
      };
    });
    let width = 0;
    let height = 0;
    let request = 0;
    let time = 0;
    let last = 0;
    let visible = true;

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
      return { ...point(t), nx: -dy / length, ny: dx / length };
    }
    let frames: ReturnType<typeof frame>[] = [];

    function bloom(t: number, radius: number, stops: [number, string][]) {
      if (!ctx) return;
      const { x, y } = point(t);
      const glow = ctx.createRadialGradient(x, y, 4, x, y, radius);
      for (const [stop, color] of stops) glow.addColorStop(stop, color);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function draw(now: number) {
      if (!ctx) return;
      if (visible && !preference.matches) request = requestAnimationFrame(draw);
      const elapsed = last ? now - last : 16.7;
      if (last && elapsed < 28 && !preference.matches) return;
      last = now;
      if (!preference.matches) time += 0.022 * Math.min(3, elapsed / 16.7);

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      bloom(0.14, 360, [[0, "#ffffffc7"], [0.16, "#5ce1d37a"], [0.45, "#5ce1d32e"], [1, "#5ce1d300"]]);
      bloom(0.64, 300, [[0, "#ffffff75"], [0.22, "#5ce1d357"], [0.55, "#5ce1d31a"], [1, "#5ce1d300"]]);

      ctx.beginPath();
      for (const { x, y } of frames) ctx.lineTo(x, y);
      ctx.lineCap = "round";
      ctx.lineWidth = 280;
      ctx.strokeStyle = "#5ce1d31f";
      ctx.stroke();
      ctx.lineWidth = 120;
      ctx.strokeStyle = "#f4f7fa24";
      ctx.stroke();

      for (let i = 0; i < strands; i++) {
        const offset = i / (strands - 1) - 0.5;
        ctx.beginPath();
        for (let j = 0; j <= steps; j++) {
          const t = j / steps;
          const pinch = 0.14 + 0.92 * Math.sin(t * Math.PI * 0.86 + 0.12) ** 0.7;
          const wave = Math.sin(t * 16 - time * 2.4 + i * 0.35) * 9 + Math.cos(t * 28 - time * 1.6 + i * 0.55) * 4;
          const distance = offset * 420 * pinch + wave;
          const { x, y, nx, ny } = frames[j];
          ctx.lineTo(x + nx * distance, y + ny * distance);
        }
        const center = Math.abs(offset);
        const alpha = (1 - center * 1.32) * (i % 4 === 0 ? 0.6 : 0.28);
        const tone = center < 0.13 ? "255,255,255" : i % 5 === 0 ? "92,225,211" : "232,237,242";
        ctx.strokeStyle = `rgba(${tone},${alpha + (center < 0.13 ? 0.22 : i % 5 === 0 ? 0.18 : 0)})`;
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
        ctx.strokeStyle = "#5ce1d3d9";
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      particles.forEach((particle, i) => {
        if (!preference.matches) particle.t = (particle.t + particle.speed * Math.min(3, elapsed / 16.7)) % 1;
        const { t, spread, size, alpha, tone } = particle;
        const { x, y, nx, ny } = frame(t);
        const pinch = 0.16 + 0.92 * Math.sin(t * Math.PI * 0.86 + 0.12) ** 0.7;
        const offset = spread * pinch + Math.sin(t * 24 - time * 2 + i) * 5;
        ctx.fillStyle = `rgba(${tone},${alpha})`;
        ctx.beginPath();
        ctx.arc(x + nx * offset, y + ny * offset, size, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function restart() {
      cancelAnimationFrame(request);
      last = 0;
      draw(performance.now());
    }
    function resize() {
      if (!canvas || !ctx) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio, 2, 4096 / Math.max(width, height, 1));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      frames = Array.from({ length: steps + 1 }, (_, i) => frame(i / steps));
      restart();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) restart();
      else cancelAnimationFrame(request);
    });
    intersection.observe(canvas);
    preference.addEventListener("change", restart);
    resize();
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      intersection.disconnect();
      preference.removeEventListener("change", restart);
    };
  }, [ambient]);

  return <canvas ref={ref} className={ambient ? "relay-stream relay-stream-ambient" : "relay-stream"} aria-hidden="true" />;
}
