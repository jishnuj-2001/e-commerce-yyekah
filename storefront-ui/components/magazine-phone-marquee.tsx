"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { usePlayAfterReveal } from "@/lib/play-after-reveal";

/** Slow drift — subpixel transform keeps this at ~60fps. */
const PX_PER_SEC = 26;
const DRAG_THRESHOLD = 6;
const RESUME_MS = 1200;

export function MagazinePhoneMarquee({
  children,
  className = "",
  reverse = false,
}: {
  children: ReactNode;
  className?: string;
  /** Second rail runs right-to-left inverted (leftward vs rightward). */
  reverse?: boolean;
}) {
  const items = Children.toArray(children);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const loopW = useRef(0);
  const paused = useRef(false);
  const dragging = useRef(false);
  const dragFrom = useRef(0);
  const dragOrigin = useRef(0);
  const didDrag = useRef(false);
  const resumeTimer = useRef(0);
  const raf = useRef(0);
  const [reduce, setReduce] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const play = usePlayAfterReveal(viewportRef);
  const playRef = useRef(play);
  playRef.current = play;

  useLayoutEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const phone = window.matchMedia("(max-width: 639px)");
    const syncMotion = () => setReduce(motion.matches);
    const syncPhone = () => setNarrow(phone.matches);
    syncMotion();
    syncPhone();
    motion.addEventListener("change", syncMotion);
    phone.addEventListener("change", syncPhone);
    window.addEventListener("resize", syncPhone);
    return () => {
      motion.removeEventListener("change", syncMotion);
      phone.removeEventListener("change", syncPhone);
      window.removeEventListener("resize", syncPhone);
    };
  }, []);

  useEffect(() => {
    if (!narrow || reduce || items.length < 2) return;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const copy = copyRef.current;
    if (!viewport || !track || !copy) return;

    offset.current = 0;
    const measure = () => {
      const gapPx = Number.parseFloat(getComputedStyle(track).columnGap);
      loopW.current = copy.offsetWidth + (Number.isFinite(gapPx) ? gapPx : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(copy);
    ro.observe(viewport);

    const apply = () => {
      const w = loopW.current;
      if (w > 1) {
        offset.current = ((offset.current % w) + w) % w;
      }
      track.style.transform = `translate3d(${-offset.current}px,0,0)`;
    };

    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 48);
      last = now;
      const w = loopW.current;
      const canLoop = w > viewport.clientWidth + 8;
      const dir = reverse ? -1 : 1;
      if (!paused.current && !dragging.current && canLoop && playRef.current) {
        offset.current += dir * (PX_PER_SEC * dt) / 1000;
        apply();
      }
      raf.current = requestAnimationFrame(tick);
    };
    apply();
    raf.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf.current);
      window.clearTimeout(resumeTimer.current);
      ro.disconnect();
    };
  }, [narrow, reduce, items.length, reverse]);

  function pause() {
    paused.current = true;
    window.clearTimeout(resumeTimer.current);
  }

  function resume() {
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      paused.current = false;
    }, RESUME_MS);
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pause();
    dragging.current = true;
    didDrag.current = false;
    dragFrom.current = e.clientX;
    dragOrigin.current = offset.current;
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    const dx = dragFrom.current - e.clientX;
    if (Math.abs(dx) > DRAG_THRESHOLD) didDrag.current = true;
    offset.current = dragOrigin.current + dx;
    const track = trackRef.current;
    const w = loopW.current;
    if (track && w > 1) {
      offset.current = ((offset.current % w) + w) % w;
      track.style.transform = `translate3d(${-offset.current}px,0,0)`;
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    dragging.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    resume();
  }

  const loop = !reduce && items.length >= 2;

  return (
    <>
      <div
        ref={viewportRef}
        className={`magazine-phone-marquee ${reduce || items.length < 2 ? "magazine-phone-marquee--static" : ""} sm:hidden ${className}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          if (didDrag.current) {
            e.preventDefault();
            e.stopPropagation();
            didDrag.current = false;
          }
        }}
      >
        <div ref={trackRef} className="magazine-phone-marquee__track">
          <div ref={copyRef} className="magazine-phone-marquee__copy">
            {items}
          </div>
          {loop ? (
            <div className="magazine-phone-marquee__copy" aria-hidden>
              {items.map((child, i) =>
                isValidElement(child)
                  ? cloneElement(child, { key: `marquee-dup-${i}` })
                  : child,
              )}
            </div>
          ) : null}
        </div>
      </div>
      <div className="hidden sm:contents">{items}</div>
    </>
  );
}
