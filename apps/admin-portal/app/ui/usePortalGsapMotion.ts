"use client";

import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";

export function usePortalGsapMotion(containerRef: RefObject<HTMLElement | null>, selector: string) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const ctx = gsap.context(() => {
        const targets = root.querySelectorAll(selector);
        if (!targets.length) return;
        gsap.fromTo(
          targets,
          { opacity: 0.78, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.42,
            stagger: 0.045,
            ease: "power2.out",
            clearProps: "transform,opacity",
          },
        );
      }, root);
      return () => ctx.revert();
    });
    return () => mm.revert();
  }, [containerRef, selector]);
}
