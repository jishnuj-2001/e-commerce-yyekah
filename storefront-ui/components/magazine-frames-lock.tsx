"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { MagazineMedia } from "@/components/magazine-media";
import type { CollageFrame } from "@/components/magazine-portrait-collage";

const DRAG_INTENT_PX = 10;
const SNAP_RATIO = 0.18;
const STEP_RATIO = 0.34;
type LockVariant = "dial" | "prism";

function FrameTile({
  frame,
  sizes,
  preload,
  ratio = "9/16",
  className = "",
  onNavigate,
}: {
  frame: CollageFrame;
  sizes: string;
  preload?: "none" | "metadata" | "auto";
  ratio?: "9/16" | "4/5";
  className?: string;
  onNavigate?: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.videoUrl ? undefined : frame.imageUrl}
      videoUrl={frame.videoUrl}
      className="magazine-frames-bleed h-full w-full"
      sizes={sizes}
      kenBurns={false}
      preload={preload}
      startAt={frame.videoUrl ? 2.4 : 0}
    />
  );
  const label = frame.caption || "View piece";
  const inner = (
    <>
      {media}
      {frame.caption ? (
        <span className="overlay-inward-bottom pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/65 to-transparent px-2.5 pb-2.5 pt-8 text-[11px] leading-snug text-white sm:px-3 sm:pb-3">
          {frame.caption}
        </span>
      ) : null}
    </>
  );
  const aspect = ratio === "4/5" ? "aspect-[4/5]" : "aspect-[9/16]";
  const box = `group relative block h-full min-h-0 min-w-0 overflow-hidden bg-ink/5 tile-route-hit ${aspect} ${className}`;

  if (frame.href) {
    return (
      <Link
        href={frame.href}
        className={box}
        aria-label={label}
        onClick={onNavigate}
      >
        {inner}
      </Link>
    );
  }

  return <div className={box}>{inner}</div>;
}

function wrapIndex(i: number, n: number) {
  return ((i % n) + n) % n;
}

function sideDir(i: number, wheel: number, n: number) {
  const x = Math.sin(((i - wheel) / n) * Math.PI * 2);
  if (Math.abs(x) < 0.08) return 0;
  return x > 0 ? 1 : -1;
}

function dialPose(i: number, wheel: number, n: number) {
  const rad = ((i - wheel) / n) * Math.PI * 2;
  const facing = Math.cos(rad);
  const x = Math.sin(rad) * 40;
  const scale = 0.8 + 0.2 * Math.max(facing, 0);
  return {
    transform: `translate(-50%, -50%) translateX(${x}%) scale(${scale})`,
    zIndex: Math.round(16 + facing * 12),
    blur: 0,
  };
}

function panoPose(i: number, wheel: number, n: number, stageW: number) {
  const w = stageW > 1 ? stageW : 360;
  const rad = ((i - wheel) / n) * Math.PI * 2;
  const facing = Math.cos(rad);
  const lateral = Math.sin(rad);
  const x = lateral * w * 0.22;
  const z = (1 - facing) * w * 0.22;
  const rotateY = lateral * 46;
  const blur = Math.max(0, (1 - Math.max(facing, 0)) * 7.5);
  return {
    transform: `translate(-50%, -50%) translate3d(${x}px, 0, ${z}px) rotateY(${rotateY}deg)`,
    zIndex: Math.round(16 + facing * 14),
    blur,
  };
}

function PhoneLockSlider({
  frames,
  variant,
}: {
  frames: CollageFrame[];
  variant: LockVariant;
}) {
  const n = frames.length;
  const prism = variant === "prism";
  const [wheel, setWheel] = useState(0);
  const [dragging, setDragging] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef(0);
  const rafRef = useRef(0);
  const startX = useRef<number | null>(null);
  const startY = useRef(0);
  const startWheel = useRef(0);
  const tracking = useRef(false);
  const dragged = useRef(false);
  const used = useRef(false);
  const [hint, setHint] = useState(prism && n > 1);
  const [railW, setRailW] = useState(0);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.offsetWidth;
      if (w > 1) setRailW(w);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    const reveal = el.closest(".section-reveal");
    const mo = reveal
      ? new MutationObserver(() => requestAnimationFrame(sync))
      : null;
    if (reveal) {
      mo?.observe(reveal, { attributes: true, attributeFilter: ["class"] });
    }
    const later = window.setTimeout(sync, 120);
    return () => {
      ro.disconnect();
      mo?.disconnect();
      window.clearTimeout(later);
    };
  }, [n]);

  const stopAnim = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }, []);

  const setWheelBoth = useCallback((w: number) => {
    wheelRef.current = w;
    setWheel(w);
  }, []);

  const animateTo = useCallback(
    (target: number) => {
      stopAnim();
      const from = wheelRef.current;
      if (Math.abs(target - from) < 0.001) {
        setWheelBoth(target);
        return;
      }
      const start = performance.now();
      const dur = Math.min(640, 380 + Math.abs(target - from) * 160);
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / dur);
        const e = 1 - (1 - t) ** 3;
        setWheelBoth(from + (target - from) * e);
        if (t < 1) rafRef.current = requestAnimationFrame(tick);
        else rafRef.current = 0;
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [setWheelBoth, stopAnim],
  );

  useEffect(() => () => stopAnim(), [stopAnim]);

  const markUsed = useCallback(() => {
    used.current = true;
    setHint(false);
  }, []);

  useEffect(() => {
    if (!prism || n < 2) return;
    const root = rootRef.current;
    const section = root?.closest(".section-reveal");
    let cancelled = false;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, ms);
      });
    const ready = () =>
      new Promise<void>((resolve) => {
        if (!section || section.classList.contains("is-in")) {
          resolve();
          return;
        }
        const mo = new MutationObserver(() => {
          if (section.classList.contains("is-in")) {
            mo.disconnect();
            resolve();
          }
        });
        mo.observe(section, { attributes: true, attributeFilter: ["class"] });
      });
    void (async () => {
      await ready();
      await wait(720);
      if (cancelled || used.current) return;
      animateTo(0.2);
      await wait(560);
      if (cancelled || used.current) return;
      animateTo(0);
      await wait(500);
      if (cancelled || used.current) return;
      animateTo(-0.2);
      await wait(560);
      if (cancelled || used.current) return;
      animateTo(0);
    })();
    return () => {
      cancelled = true;
    };
  }, [prism, n, animateTo]);

  const stepPx = useCallback(() => {
    const w = rootRef.current?.offsetWidth || railW || 320;
    return w * STEP_RATIO;
  }, [railW]);

  function stepBySide(i: number) {
    if (n < 2) return;
    markUsed();
    const dir = sideDir(i, wheelRef.current, n);
    if (!dir) return;
    animateTo(Math.round(wheelRef.current) + dir);
  }

  function endDrag(clientX: number) {
    const origin = startX.current;
    startX.current = null;
    tracking.current = false;
    setDragging(false);
    if (origin == null || n < 2) return;
    const dx = clientX - origin;
    const step = stepPx();
    if (Math.abs(dx) >= step * SNAP_RATIO) {
      dragged.current = true;
      const dir = dx > 0 ? -1 : 1;
      animateTo(Math.round(startWheel.current) + dir);
    } else {
      animateTo(Math.round(startWheel.current));
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (n < 2) return;
    markUsed();
    startX.current = e.clientX;
    startY.current = e.clientY;
    startWheel.current = wheelRef.current;
    tracking.current = false;
    dragged.current = false;
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const origin = startX.current;
    if (origin == null) return;
    const dx = e.clientX - origin;
    const dy = e.clientY - startY.current;
    if (!tracking.current) {
      if (Math.abs(dx) < DRAG_INTENT_PX) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        startX.current = null;
        return;
      }
      tracking.current = true;
      stopAnim();
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const step = stepPx();
    const max = 1.15;
    const delta = Math.max(-max, Math.min(max, -dx / step));
    setWheelBoth(startWheel.current + delta);
    if (Math.abs(dx) > 6) dragged.current = true;
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (tracking.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    endDrag(e.clientX);
  }

  const ratio = prism ? "4/5" : "9/16";
  const rootCls = prism
    ? "magazine-lock magazine-prism"
    : "magazine-lock";

  if (n === 1) {
    return (
      <div className={`${rootCls} magazine-lock--single mx-auto w-full`}>
        <div className="magazine-lock-cell is-center">
          <FrameTile
            frame={frames[0]}
            sizes="56vw"
            preload="auto"
            ratio={ratio}
          />
        </div>
      </div>
    );
  }

  const front = wrapIndex(Math.round(wheel), n);

  const stage = (
    <div
      ref={rootRef}
      className={`${rootCls} mx-auto w-full ${dragging ? "is-dragging" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        endDrag(e.clientX);
      }}
    >
      {frames.map((frame, i) => {
        const pose = prism ? panoPose(i, wheel, n, railW) : dialPose(i, wheel, n);
        const selected = i === front;
        const wing = prism ? sideDir(i, wheel, n) : 0;
        return (
          <div
            key={`${frame.videoUrl || frame.imageUrl}|${i}`}
            className={`magazine-lock-cell ${prism ? "magazine-prism-cell" : ""} ${
              selected ? "is-center" : "is-side"
            } ${wing < 0 ? "is-left" : wing > 0 ? "is-right" : ""}`}
            style={{
              transform: pose.transform,
              zIndex: pose.zIndex,
            }}
            aria-hidden={!selected}
          >
            <div
              className="magazine-lock-focus h-full w-full"
              style={
                prism && pose.blur > 0.35
                  ? { filter: `blur(${pose.blur}px)` }
                  : undefined
              }
            >
            <FrameTile
              frame={{ ...frame, href: undefined }}
              sizes={selected ? "52vw" : "46vw"}
              preload="auto"
              ratio={ratio}
            />
            </div>
            {selected ? (
              <Link
                href={frame.href || "#"}
                className="absolute inset-0 z-[2] block magazine-still-hit"
                aria-label={frame.caption || "View piece"}
                onClick={(e) => {
                  if (dragged.current || !frame.href) e.preventDefault();
                }}
              />
            ) : (
              <button
                type="button"
                className="absolute inset-0 z-[2] block"
                aria-label={prism ? "Turn to this look" : "Show neighbouring reel"}
                onClick={() => {
                  if (dragged.current) return;
                  stepBySide(i);
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );

  if (!prism) return stage;

  return (
    <div className="magazine-prism-wrap">
      <div className="magazine-pano-clip">{stage}</div>
      {hint ? (
        <p className="magazine-prism-hint" aria-hidden>
          Tap a side to turn
        </p>
      ) : null}
    </div>
  );
}

function LockBand({
  frames,
  variant,
}: {
  frames: CollageFrame[];
  variant: LockVariant;
}) {
  if (!frames.length) return null;
  const prism = variant === "prism";
  const ratio = prism ? "4/5" : "9/16";

  const grid = (
    <div
      className={`magazine-reveal-media mx-auto grid w-full max-w-[1400px] gap-3 sm:gap-4 lg:gap-6 ${
        frames.length === 1
          ? "max-w-sm"
          : frames.length === 2
            ? "grid-cols-2 max-w-3xl"
            : "grid-cols-3"
      }`}
    >
      {frames.map((frame, index) => (
        <FrameTile
          key={`${frame.videoUrl || ""}|${frame.imageUrl}|${index}`}
          frame={frame}
          sizes="30vw"
          preload={index < 2 ? "auto" : "metadata"}
          ratio={ratio}
        />
      ))}
    </div>
  );

  if (prism) return grid;

  return (
    <>
      <div className="hidden sm:block">{grid}</div>
      <div className="magazine-reveal-lock mx-auto w-full max-w-[1400px] sm:hidden">
        <PhoneLockSlider frames={frames} variant={variant} />
      </div>
    </>
  );
}

/** Three-up 9:16 grid on desktop; briefcase dial on the phone. */
export function MagazineFramesLock({ frames }: { frames: CollageFrame[] }) {
  return <LockBand frames={frames} variant="dial" />;
}

/** Three-up 4:5 still grid, same content width as the other magazine bands. */
export function MagazineLooksLock({ frames }: { frames: CollageFrame[] }) {
  return <LockBand frames={frames} variant="prism" />;
}
