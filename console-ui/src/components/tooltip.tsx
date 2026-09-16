"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type Place = "top" | "bottom";
type Align = "center" | "left" | "right";

function computePos(anchor: DOMRect) {
  const place: Place = anchor.top < 72 ? "bottom" : "top";
  let align: Align = "center";
  if (anchor.left < 120) align = "left";
  else if (window.innerWidth - anchor.right < 120) align = "right";
  return { place, align };
}

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState({
    top: 0,
    left: 0,
    place: "top" as Place,
    align: "center" as Align,
  });
  const tipId = useId();

  useEffect(() => setMounted(true), []);

  useLayoutEffect(() => {
    if (!open || !wrapRef.current) return;
    function measure() {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const { place, align } = computePos(rect);
      let left = rect.left + rect.width / 2;
      if (align === "left") left = rect.left;
      if (align === "right") left = rect.right;
      const top = place === "top" ? rect.top - 8 : rect.bottom + 8;
      setCoords({ top, left, place, align });
    }
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [open, content]);

  if (!content) return <>{children}</>;

  const transform =
    coords.align === "center"
      ? "translateX(-50%)"
      : coords.align === "right"
        ? "translateX(-100%)"
        : "translateX(0)";

  return (
    <span
      ref={wrapRef}
      className="ui-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {mounted && open
        ? createPortal(
            <span
              id={tipId}
              role="tooltip"
              className="fixed z-[400] max-w-[16rem] rounded-[8px] border border-line bg-surface-solid px-2.5 py-1.5 text-[12px] font-medium leading-snug text-ink-soft shadow-md"
              data-tip-place={coords.place}
              style={{
                top: coords.top,
                left: coords.left,
                transform:
                  coords.place === "top"
                    ? `${transform} translateY(-100%)`
                    : transform,
              }}
            >
              {content}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

export function InfoTip({ content }: { content: string }) {
  return (
    <Tooltip content={content}>
      <button type="button" className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-[10px] font-semibold italic leading-none text-[var(--accent)] transition hover:bg-[rgba(37,99,235,0.18)]" aria-label={content}>
        i
      </button>
    </Tooltip>
  );
}
