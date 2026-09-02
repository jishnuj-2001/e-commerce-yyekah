"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CircleLoader } from "@/components/loader";

const MIN_STAGE_HEIGHT = 280;

export function SettingsPanelStage({
  loading = false,
  loaderLabel = "Loading…",
  sectionKey,
  wide = false,
  children,
}: {
  loading?: boolean;
  loaderLabel?: string;
  sectionKey: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(MIN_STAGE_HEIGHT);

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;

    function measure() {
      if (!el) return;
      const next = Math.max(MIN_STAGE_HEIGHT, el.getBoundingClientRect().height);
      setHeight(next);
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sectionKey, loading, children]);

  return (
    <div
      className="settings-panel-stage relative overflow-hidden"
      style={{ height }}
    >
      <div
        ref={innerRef}
        key={sectionKey}
        className={`settings-panel-in ${wide ? "max-w-none" : "max-w-3xl"}`}
      >
        {children}
      </div>
      {loading ? (
        <div
          className="settings-panel-stage-overlay absolute inset-0 z-10 flex items-center justify-center"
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
