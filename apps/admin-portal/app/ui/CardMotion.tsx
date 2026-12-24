"use client";

import { gsap } from "gsap";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const cardSelector = [
  ".course-intro", ".course-card", ".offer-hero", ".offer-content > section",
  ".checkout-panel", ".public-status", ".contact-content > section",
  ".chat-stage .chat-window", ".entry-form-panel", ".sp-auth-card",
  ".sp-panel", ".sp-stat", ".sp-course-card", ".ops-panel",
  ".admin13-metric", ".hub-canvas :is(section, form).bg-white",
].join(", ");

export default function CardMotion() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/") return;

    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      const played = new WeakSet<Element>();
      const observed = new Set<Element>();
      const running = new Map<Element, () => void>();

      const viewport = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting || !observed.has(target) || !target.isConnected) continue;
          viewport.unobserve(target);
          observed.delete(target);
          played.add(target);
          if (target.contains(document.activeElement)) continue;

          // Animate without changing DOM attributes while a streamed subtree hydrates.
          const duration = 480;
          const animation = target.animate([
            { translate: "0 14px", opacity: 0.75 },
            { translate: "none", opacity: 1 },
          ], { duration, fill: "both" });
          animation.pause();
          animation.currentTime = 0;

          const tween = gsap.to(animation, {
            currentTime: duration,
            duration: duration / 1000,
            ease: "power2.out",
            onComplete() {
              animation.cancel();
              running.delete(target);
            },
          });
          running.set(target, () => {
            tween.kill();
            animation.cancel();
          });
        }
      });

      function observeCards() {
        for (const card of observed) {
          if (!card.isConnected || card.closest("[inert]")) {
            viewport.unobserve(card);
            observed.delete(card);
          }
        }
        for (const card of document.querySelectorAll(cardSelector)) {
          if (played.has(card) || observed.has(card) || card.closest("[inert]")) continue;
          observed.add(card);
          viewport.observe(card);
        }
      }

      // Streamed pages and client-side data can add cards after navigation.
      const content = new MutationObserver((records) => {
        if (records.some(({ type, addedNodes, removedNodes }) =>
          type === "attributes" ||
          Array.from(addedNodes).some(node => node instanceof Element) ||
          Array.from(removedNodes).some(node => node instanceof Element),
        )) observeCards();
      });
      content.observe(document.body, { childList: true, subtree: true, attributeFilter: ["inert"] });
      observeCards();

      return () => {
        content.disconnect();
        viewport.disconnect();
        for (const cancel of running.values()) cancel();
      };
    });

    return () => motion.revert();
  }, [pathname]);

  return null;
}
