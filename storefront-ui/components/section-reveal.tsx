"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";
import { waitForContent } from "@/lib/content-ready";

export type RevealVariant =
  | "rise"
  | "fade"
  | "fade-up"
  | "slide"
  | "fade-down"
  | "fade-left"
  | "fade-right"
  | "zoom"
  | "clip"
  | "inward-left"
  | "inward-right"
  | "inward-top"
  | "inward-bottom";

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
  /** Shown until media in this band has loaded, then the enter runs. */
  skeleton?: ReactNode;
};

/**
 * Media starts loading on mount. Scroll only gates the reveal.
 * If the band is on screen before media is ready, the skeleton stays up.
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
  skeleton,
}: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const seenRef = useRef(false);
  const readyRef = useRef(!skeleton);
  const [mediaReady, setMediaReady] = useState(!skeleton);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      readyRef.current = true;
      seenRef.current = true;
      setMediaReady(true);
      setInView(true);
      return;
    }

    let cancelled = false;
    const tryReveal = () => {
      if (cancelled) return;
      if (seenRef.current && readyRef.current) setInView(true);
    };

    void waitForContent(el).then(() => {
      if (cancelled) return;
      readyRef.current = true;
      setMediaReady(true);
      tryReveal();
    });

    const markSeen = () => {
      seenRef.current = true;
      tryReveal();
    };

    const marquee = item ? el.closest(".magazine-phone-marquee") : null;
    const ioTarget = marquee || el;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          markSeen();
          if (once) io.disconnect();
        } else if (!once) {
          seenRef.current = false;
          setInView(false);
        }
      },
      marquee
        ? { rootMargin: "0px", threshold: 0.02 }
        : { rootMargin: "18% 0px 22% 0px", threshold: 0.01 },
    );
    io.observe(ioTarget);

    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    if (rect.top < vh * 0.98 && rect.bottom > 0) markSeen();

    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [once, item, skeleton]);

  const showSkel = Boolean(skeleton) && !mediaReady;

  return (
    <Tag
      ref={ref as never}
      className={`section-reveal section-reveal--${variant}${
        item ? " section-reveal-item" : ""
      }${skeleton ? " has-skel" : ""} ${inView ? "is-in" : ""} ${className}`}
      style={{
        ...style,
        transitionDelay: inView && delay ? `${delay}ms` : undefined,
      }}
    >
      {showSkel ? (
        <div className="magazine-band-skel" aria-hidden>
          {skeleton}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}
