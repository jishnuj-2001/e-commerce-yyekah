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
import SectionReveal from "@/components/section-reveal";
import {
  framesFromSection,
  type CollageFrame,
} from "@/components/magazine-portrait-collage";
import type { CollectionSection } from "@/lib/collections-api";
import { mediaHref } from "@/lib/magazine-shop-links";
import { magazineStillCaption } from "@/lib/magazine-band-copy";

export const FRAMES_MAX = 3;
const DRAG_INTENT_PX = 10;
const SNAP_RATIO = 0.18;
const STEP_RATIO = 0.34;
const RADIUS_RATIO = 0.34;

type FrameProduct = { id: string; name: string };

function resolveFrame(
  frame: CollageFrame,
  index: number,
  products: FrameProduct[],
  shopHref?: string,
): CollageFrame {
  const explicit = String(frame.productId || "").trim();
  const fallback = products[index];
  const product =
    (explicit && products.find((p) => p.id === explicit)) || fallback || null;
  const href =
    (product ? `/product/${product.id}` : "") ||
    mediaHref(products, index, explicit, shopHref);
  const caption = magazineStillCaption(
    String(frame.caption || "").trim() || String(product?.name || "").trim(),
  );
  return { ...frame, href, caption, productId: product?.id || explicit };
}

function FrameTile({
  frame,
  sizes,
  preload,
  className = "",
  onNavigate,
}: {
  frame: CollageFrame;
  sizes: string;
  preload?: "none" | "metadata" | "auto";
  className?: string;
  onNavigate?: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const media = (
    <MagazineMedia
      imageUrl={frame.imageUrl}
      videoUrl={frame.videoUrl}
      className="magazine-frames-bleed h-full w-full"
      sizes={sizes}
      kenBurns={false}
      preload={preload}
    />
  );
  const label = frame.caption || "View piece";
  const inner = (
    <>
      {media}
      {frame.caption ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/65 to-transparent px-2.5 pb-2.5 pt-8 text-[11px] leading-snug text-white sm:px-3 sm:pb-3">
          {frame.caption}
        </span>
      ) : null}
    </>
  );
  const box = `group relative block h-full min-h-0 min-w-0 overflow-hidden bg-ink/5 tile-route-hit aspect-[9/16] ${className}`;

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

function nearestWheel(i: number, wheel: number, n: number) {
  let best = i;
  for (const k of [i - n, i, i + n]) {
    if (Math.abs(k - wheel) < Math.abs(best - wheel)) best = k;
  }
  return best;
}

function lockPose(i: number, wheel: number, n: number, radiusX: number) {
  const rad = ((i - wheel) / n) * Math.PI * 2;
  const facing = Math.cos(rad);
  const x = Math.sin(rad) * radiusX;
  const z = (1 - Math.cos(rad)) * radiusX * 0.45;
  const scale = 0.94 + 0.06 * facing;
  const rotateY = -Math.sin(rad) * 18;
  const opacity =
    facing < -0.7 ? 0.12 + 0.35 * (facing + 1) : 0.88 + 0.12 * Math.max(facing, 0);
  return {
    x,
    z,
    scale,
    rotateY,
    opacity,
    zIndex: Math.round(16 + facing * 12),
    facing,
  };
}

function PhoneLockSlider({ frames }: { frames: CollageFrame[] }) {
  const n = frames.length;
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
  const [railW, setRailW] = useState(0);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = () => setRailW(el.offsetWidth);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
      const dur = Math.min(620, 360 + Math.abs(target - from) * 180);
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

  const stepPx = useCallback(() => {
    const w = rootRef.current?.offsetWidth || railW || 320;
    return w * STEP_RATIO;
  }, [railW]);

  function goToIndex(i: number) {
    if (n < 2) return;
    animateTo(nearestWheel(wrapIndex(i, n), wheelRef.current, n));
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
      animateTo(Math.round(startWheel.current + dir));
    } else {
      animateTo(Math.round(startWheel.current));
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (n < 2) return;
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

  if (n === 1) {
    return (
      <div className="magazine-lock magazine-lock--single mx-auto w-full">
        <div className="magazine-lock-cell is-center">
          <FrameTile frame={frames[0]} sizes="56vw" preload="auto" />
        </div>
      </div>
    );
  }

  const front = wrapIndex(Math.round(wheel), n);
  const radiusX = (railW || 320) * RADIUS_RATIO;

  return (
    <div
      ref={rootRef}
      className={`magazine-lock mx-auto w-full ${dragging ? "is-dragging" : ""}`}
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
        const pose = lockPose(i, wheel, n, radiusX);
        const selected = i === front;
        return (
          <div
            key={`${frame.videoUrl || frame.imageUrl}|${i}`}
            className={`magazine-lock-cell ${selected ? "is-center" : "is-side"}`}
            style={{
              transform: `translate(-50%, -50%) translate3d(${pose.x}px, 0, ${-pose.z}px) rotateY(${pose.rotateY}deg) scale(${pose.scale})`,
              opacity: pose.opacity,
              zIndex: pose.zIndex,
            }}
            aria-hidden={!selected}
          >
            <FrameTile
              frame={{ ...frame, href: undefined }}
              sizes={selected ? "52vw" : "46vw"}
              preload="auto"
            />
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
                aria-label="Show neighbouring reel"
                onClick={() => {
                  if (dragged.current) return;
                  goToIndex(i);
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function CollectionReelsBand({
  section,
  products = [],
  shopHref,
}: {
  section: CollectionSection;
  products?: FrameProduct[];
  shopHref?: string;
}) {
  const frames = framesFromSection(section, [], FRAMES_MAX)
    .filter((f) => f.imageUrl || f.videoUrl)
    .map((f, i) => resolveFrame(f, i, products, shopHref));

  if (!frames.length) return null;

  return (
    <SectionReveal
      as="section"
      variant="fade-up"
      className="magazine-section magazine-frames magazine-inset py-5 sm:py-6 lg:py-8"
    >
      <div
        className={`magazine-reveal-media mx-auto hidden max-w-[1400px] sm:grid sm:gap-4 lg:gap-6 ${
          frames.length === 1
            ? "sm:max-w-sm"
            : frames.length === 2
              ? "sm:grid-cols-2 sm:max-w-3xl"
              : "sm:grid-cols-3"
        }`}
      >
        {frames.map((frame, index) => (
          <FrameTile
            key={`${frame.videoUrl || ""}|${frame.imageUrl}|${index}`}
            frame={frame}
            sizes="30vw"
            preload={index < 2 ? "auto" : "metadata"}
          />
        ))}
      </div>
      <div className="magazine-reveal-media sm:hidden">
        <PhoneLockSlider frames={frames} />
      </div>
    </SectionReveal>
  );
}
