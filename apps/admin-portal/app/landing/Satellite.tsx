"use client";

import { gsap } from "gsap";
import { useEffect, useRef } from "react";

export default function Satellite() {
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      let active = true;
      let dispose: (() => void) | undefined;
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        import("./satellite-scene")
          .then(({ createSatellite }) => {
            if (active) dispose = createSatellite(element);
          })
          .catch(() => { /* Keep the poster when WebGL cannot start. */ });
      }, { rootMargin: "320px" });
      observer.observe(element);
      return () => {
        active = false;
        observer.disconnect();
        dispose?.();
      };
    });
    return () => media.revert();
  }, []);

  return (
    <figure className="about-satellite" data-reveal={100}>
      <div className="about-satellite-frame" ref={frame}>
        <canvas aria-hidden="true" />
      </div>
      <figcaption>
        <strong>Vệ tinh Landsat 7</strong>
        <span className="about-satellite-credits">
          <a href="https://science.nasa.gov/3d-resources/landsat-7/">NASA / Christopher M. Garcia</a>
          <a href="https://svs.gsfc.nasa.gov/4851/">Bản đồ sao NASA SVS / Gaia DR2</a>
        </span>
      </figcaption>
    </figure>
  );
}
