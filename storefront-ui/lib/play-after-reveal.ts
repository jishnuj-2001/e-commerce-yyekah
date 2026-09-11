"use client";

import { useEffect, useState, type RefObject } from "react";
import { waitForContent } from "@/lib/content-ready";

const REVEAL_SETTLE_MS = 1150;
const FAILSAFE_MS = 2200;

function firstCopy(root: HTMLElement) {
  return (
    root.querySelector(
      ":scope > .magazine-phone-marquee__track > .magazine-phone-marquee__copy",
    ) || root.querySelector(".magazine-phone-marquee__copy")
  );
}

/** Wait on the wrapping band or the first on-screen tile — never off-screen copies. */
function watchTarget(root: HTMLElement): Element | null {
  const ancestor = root.closest(".section-reveal");
  if (ancestor && ancestor !== root) return ancestor;
  const scope = firstCopy(root) || root;
  return scope.querySelector(".section-reveal, .section-reveal-item");
}

export function usePlayAfterReveal(rootRef: RefObject<HTMLElement | null>) {
  const [play, setPlay] = useState(false);

  useEffect(() => {
    if (play) return;
    const root = rootRef.current;
    if (!root || typeof window === "undefined") {
      setPlay(true);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlay(true);
      return;
    }

    let settle = 0;
    let failsafe = 0;
    let armed = false;

    const revealedEl = () => watchTarget(root);

    const check = () => {
      if (armed) return;
      const target = revealedEl();
      if (!target || target.classList.contains("is-in")) {
        armed = true;
        settle = window.setTimeout(() => {
          void waitForContent(root).then(() => setPlay(true));
        }, target ? REVEAL_SETTLE_MS : 0);
      }
    };

    const onVisible = () => {
      check();
      if (!failsafe) {
        failsafe = window.setTimeout(() => setPlay(true), FAILSAFE_MS);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onVisible();
      },
      { threshold: 0.02 },
    );
    const ioTarget = revealedEl() || root;
    io.observe(ioTarget);

    const rect = ioTarget.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh && rect.bottom > 0) onVisible();

    check();
    const mo = new MutationObserver(check);
    mo.observe(ioTarget, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      io.disconnect();
      mo.disconnect();
      window.clearTimeout(settle);
      window.clearTimeout(failsafe);
    };
  }, [play, rootRef]);

  return play;
}
