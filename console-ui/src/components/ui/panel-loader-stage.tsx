"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CircleLoader } from "@/components/loader";

const MIN_STAGE_HEIGHT = 280;

export function PanelLoaderStage({
  loading = false,
  loaderLabel = "Loading…",
  stageKey,
  minHeight = MIN_STAGE_HEIGHT,
  dimContent = true,
  children,
}: {
  loading?: boolean;
  loaderLabel?: string;
  /** Remount / remeasure when content identity changes */
  stageKey?: string;
  minHeight?: number;
  /** Fade content under overlay while refreshing */
  dimContent?: boolean;
  children: React.ReactNode;
}) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(minHeight);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;

    function measure() {
      if (!el) return;
      const next = Math.max(minHeight, el.getBoundingClientRect().height);
      setHeight(next);
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageKey, loading, minHeight, children]);

  return (
    <div
      className="panel-loader-stage relative overflow-hidden"
      style={{ minHeight: height }}
    >
      <div
        ref={innerRef}
        className={
          loading && dimContent
            ? "panel-loader-stage-content panel-loader-stage-content--dim"
            : "panel-loader-stage-content"
        }
      >
        {children}
      </div>
      {loading ? (
        <div
          className="panel-loader-stage-overlay absolute inset-0 z-10 flex items-center justify-center"
          role="status"
          aria-live="polite"
          aria-label={loaderLabel}
        >
          <CircleLoader label={loaderLabel} />
        </div>
      ) : null}
    </div>
  );
}
