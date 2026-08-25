import type { ReactNode } from "react";

export function Spinner({
  className = "h-4 w-4",
  tone = "current",
}: {
  className?: string;
  tone?: "current" | "light" | "dark";
}) {
  const border =
    tone === "light"
      ? "border-white/30 border-t-white"
      : tone === "dark"
        ? "border-ink/20 border-t-ink"
        : "border-ink/25 border-t-ink";

  return (
    <span
      className={`inline-block shrink-0 animate-spin rounded-full border-2 ${border} ${className}`}
      aria-hidden
    />
  );
}

/**
 * Keeps button/label size stable while busy: idle content stays in layout
 * (invisible) and a spinner overlays it. Avoids grow/shrink when a loader appears.
 */
export function BusyContent({
  busy,
  children,
  className = "",
  spinnerClassName = "h-4 w-4",
  tone = "current",
}: {
  busy: boolean;
  children: ReactNode;
  className?: string;
  spinnerClassName?: string;
  tone?: "current" | "light" | "dark";
}) {
  return (
    <span
      className={`relative inline-flex max-w-full items-center justify-center ${className}`}
      aria-busy={busy || undefined}
    >
      <span
        className={`inline-flex max-w-full items-center justify-center gap-2 ${
          busy ? "invisible" : ""
        }`}
      >
        {children}
      </span>
      {busy ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Spinner className={spinnerClassName} tone={tone} />
        </span>
      ) : null}
    </span>
  );
}

export default function Loader({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <Spinner className="h-10 w-10" tone="dark" />
      <p className="text-[10px] uppercase tracking-[0.22em] text-muted">
        Loading…
      </p>
    </div>
  );
}
