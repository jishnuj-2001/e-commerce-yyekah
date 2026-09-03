"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";

type Props = {
  children: ReactNode;
  className?: string;
  /** Extra delay after enter (ms) */
  delay?: number;
  /** Only animate once when first visible */
  once?: boolean;
  as?: ElementType;
  /** Enter motion */
  variant?:
    | "rise"
    | "fade"
    | "fade-up"
    | "slide"
    | "fade-down"
    | "fade-left"
    | "fade-right";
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

    // Eager: if already near viewport on mount, show immediately (avoids blank bands).
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 0.92 && rect.bottom > vh * 0.08) {
      setInView(true);
      if (once) return;
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) {
          setInView(false);
        }
      },
      { rootMargin: "18% 0px 18% 0px", threshold: 0.01 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [once]);

  return (
    <Tag
      ref={ref as never}
      className={`section-reveal section-reveal--${variant} ${
        inView ? "is-in" : ""
      } ${className}`}
      style={{
        ...style,
        transitionDelay: inView && delay ? `${delay}ms` : undefined,
      }}
    >
      {children}
    </Tag>
  );
}
