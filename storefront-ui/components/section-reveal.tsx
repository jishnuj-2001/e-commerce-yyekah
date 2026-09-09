"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";

export type RevealVariant =
  | "rise"
  | "fade"
  | "fade-up"
  | "slide"
  | "fade-down"
  | "fade-left"
  | "fade-right"
  | "zoom"
  | "clip";

type Props = {
  children: ReactNode;
  className?: string;
  /** Extra delay after enter (ms) */
  delay?: number;
  /** Only animate once when first visible */
  once?: boolean;
  as?: ElementType;
  /** Enter motion */
  variant?: RevealVariant;
  /** Item starts hidden and animates on its own, not with the parent band. */
  item?: boolean;
  style?: CSSProperties;
};

/**
 * Android-emphasized section enter when scrolled into view.
 */
export default function SectionReveal({
  children,
  className = "",
  delay = 0,
  once = true,
  as: Tag = "div",
  variant = "rise",
  item = false,
  style,
}: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setInView(true);
      return;
    }

    // Bands already on screen stay visible. Item tiles still enter so first
    // stills can blur/slide in instead of appearing fully formed.
    if (!item) {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (rect.top < vh * 0.92 && rect.bottom > vh * 0.08) {
        setInView(true);
        if (once) return;
      }
    }

    // Tiles inside the phone marquee live in overflow + a translating
    // track, so observing the tile itself never intersects. Watch the
    // marquee viewport instead.
    const marquee = item ? el.closest(".magazine-phone-marquee") : null;
    const ioTarget = marquee || el;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) {
          setInView(false);
        }
      },
      marquee
        ? { rootMargin: "0px", threshold: 0.02 }
        : { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );
    io.observe(ioTarget);
    return () => io.disconnect();
  }, [once, item]);

  return (
    <Tag
      ref={ref as never}
      className={`section-reveal section-reveal--${variant}${
        item ? " section-reveal-item" : ""
      } ${inView ? "is-in" : ""} ${className}`}
      style={{
        ...style,
        transitionDelay: inView && delay ? `${delay}ms` : undefined,
      }}
    >
      {children}
    </Tag>
  );
}
