import fs from "fs";
import path from "path";

const root = path.resolve(".");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}
function write(rel, content) {
  fs.writeFileSync(path.join(root, rel), content);
  console.log("wrote", rel);
}
function mustReplace(rel, from, to, label) {
  const t = read(rel);
  if (!t.includes(from)) {
    throw new Error(`Missing ${label} in ${rel}`);
  }
  write(rel, t.replace(from, to));
}

// --- Dashboard polish ---
{
  const rel = "console-ui/src/app/page.tsx";
  let t = read(rel);
  const oldRevenue = `              <StatTile
                label="Revenue"
                value={formatINR(k.revenuePaise / 100)}
                hint={deltaText(extra.deltas?.revenuePct) || undefined}
                info="Paid GMV in range."
              />`;
  const newRevenue = `              <div className="rounded-lg border border-line bg-surface px-4 py-3.5">
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                  Revenue
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold">
                  {formatINR(k.revenuePaise / 100)}
                </p>
                <Spark values={revenueSeries.map((d) => d.revenue)} />
                <p className="mt-1 text-[11px] text-muted">
                  {deltaText(extra.deltas?.revenuePct)}
                </p>
              </div>`;
  if (!t.includes(oldRevenue)) throw new Error("Revenue block missing");
  t = t.replace(oldRevenue, newRevenue);

  const marker = `          <div className="grid gap-4 lg:grid-cols-3">
            {(
              [
                ["Category", mix(extra.charts?.byCategory)],`;
  const ordersChart = `          <Panel>
            <h2 className="text-sm font-semibold">Orders / day</h2>
            <div className="mt-4 h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={revenueSeries}>
                  <CartesianGrid stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <ReTooltip contentStyle={tooltipStyle} />
                  <Line
                    type="monotone"
                    dataKey="orders"
                    stroke="#059669"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-3">
            {(
              [
                ["Category", mix(extra.charts?.byCategory)],`;
  if (!t.includes(marker)) throw new Error("Category marker missing");
  t = t.replace(marker, ordersChart);
  write(rel, t);
}

// --- Tooltip CSS: viewport-safe flip ---
{
  const rel = "console-ui/src/app/globals.css";
  let t = read(rel);
  const old = `.ui-tip-bubble {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);`;
  const neu = `.ui-tip {
  position: relative;
}
.ui-tip-bubble {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translateX(-50%);
  z-index: 80;
  max-width: min(16rem, calc(100vw - 1.5rem));
  white-space: normal;
  pointer-events: none;
}
.ui-tip[data-tip-place="bottom"] .ui-tip-bubble {
  bottom: auto;
  top: calc(100% + 8px);
}
.ui-tip[data-tip-align="right"] .ui-tip-bubble {
  left: auto;
  right: 0;
  transform: none;
}
.ui-tip[data-tip-align="left"] .ui-tip-bubble {
  left: 0;
  transform: none;
}
.ui-tip-bubble-PLACEHOLDER {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);`;
  if (!t.includes(old)) {
    console.log("tooltip css already patched or missing; skipping structural replace");
  } else {
    // Keep original properties after the opening we matched — only inject rules before first bubble block
    t = t.replace(
      `.ui-tip-bubble {`,
      `.ui-tip[data-tip-place="bottom"] .ui-tip-bubble {
  bottom: auto;
  top: calc(100% + 8px);
}
.ui-tip[data-tip-align="right"] .ui-tip-bubble {
  left: auto;
  right: 0;
  transform: none;
}
.ui-tip[data-tip-align="left"] .ui-tip-bubble {
  left: 0;
  transform: none;
}
.ui-tip-bubble {`,
    );
    write(rel, t);
  }
}

// --- Tooltip component: measure + clamp ---
{
  const rel = "console-ui/src/components/tooltip.tsx";
  write(
    rel,
    `"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: ReactNode;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<"top" | "bottom">("top");
  const [align, setAlign] = useState<"center" | "left" | "right">("center");

  useLayoutEffect(() => {
    function measure() {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const nextPlace = rect.top < 56 ? "bottom" : "top";
      let nextAlign: "center" | "left" | "right" = "center";
      if (rect.left < 96) nextAlign = "left";
      else if (window.innerWidth - rect.right < 96) nextAlign = "right";
      setPlace(nextPlace);
      setAlign(nextAlign);
    }
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [content]);

  if (!content) return <>{children}</>;
  return (
    <span
      ref={wrapRef}
      className="ui-tip"
      data-tip-place={place}
      data-tip-align={align === "center" ? undefined : align}
    >
      {children}
      <span className="ui-tip-bubble" role="tooltip">
        {content}
      </span>
    </span>
  );
}

export function InfoTip({ content }: { content: string }) {
  return (
    <Tooltip content={content}>
      <button
        type="button"
        className="ui-tip-btn"
        aria-label={content}
        tabIndex={0}
      >
        i
      </button>
    </Tooltip>
  );
}
`,
  );
}

console.log("phase1 ok");
