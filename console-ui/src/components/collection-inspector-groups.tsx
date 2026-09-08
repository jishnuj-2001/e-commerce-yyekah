"use client";

import { useState } from "react";

export function InspectorGroup({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line last:border-b-0">
      <button
        type="button"
        className="flex w-full items-center justify-between py-2.5 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
          {title}
        </span>
        <span className="text-[13px] text-muted" aria-hidden>
          {open ? "–" : "+"}
        </span>
      </button>
      {open ? <div className="space-y-3 pb-4">{children}</div> : null}
    </section>
  );
}

export function VisibilityToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 py-1 text-left"
    >
      <span>
        <span className="block text-[13px] font-medium text-ink">
          Visible on storefront
        </span>
        <span className="mt-0.5 block text-[11px] text-muted">
          Hide without deleting content.
        </span>
      </span>
      <span className={`canva-inspector-switch ${on ? "is-on" : ""}`} />
    </button>
  );
}
