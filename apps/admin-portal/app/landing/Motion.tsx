"use client";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useEffect } from "react";

export default function Motion() {
  useEffect(() => {
    const root = document.querySelector(".ascend");
    if (!root) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.registerPlugin(ScrollTrigger);

      root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((element) => {
        const delay = Number(element.dataset.reveal) / 1000;
        const timeline = gsap.timeline({
          scrollTrigger: { trigger: element, start: "18% 92%", once: true },
        });
        timeline.from(element, {
          opacity: 0,
          y: 26,
          duration: 0.7,
          ease: "power3.out",
          immediateRender: true,
        }, delay);

        if (element.classList.contains("dashboard")) {
          timeline
            .from(element.querySelectorAll(".dash-bar"), {
              scaleY: 0,
              duration: 0.8,
              stagger: 0.09,
              ease: "power1.inOut",
              immediateRender: true,
            }, delay)
            .from(element.querySelectorAll(".dash-fill"), {
              scaleX: 0,
              duration: 0.9,
              ease: "power1.inOut",
              immediateRender: true,
            }, delay + 0.3);
        }
      });

      const lenis = new Lenis({
        autoRaf: true,
        duration: 1.15,
        smoothWheel: true,
        touchMultiplier: 1.5,
        anchors: true,
        virtualScroll: () => {
          // Preserve native scrollbar/keyboard jumps before smoothing the next wheel event.
          if (Math.abs(lenis.actualScroll - lenis.animatedScroll) > 2)
            lenis.scrollTo(lenis.actualScroll, { immediate: true });
          return true;
        },
      });
      lenis.on("scroll", ScrollTrigger.update);

      // The streamed course list can shift the sections below it after hydration.
      const resize = new ResizeObserver(() => ScrollTrigger.refresh(true));
      resize.observe(root);

      return () => {
        resize.disconnect();
        lenis.destroy();
      };
    });
    return () => media.revert();
  }, []);
  return null;
}
