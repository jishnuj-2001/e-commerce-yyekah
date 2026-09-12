"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

/**
 * Android Material–style indeterminate circular progress.
 */
export function Spinner({
  className = "h-5 w-5",
  tone = "current",
}: {
  className?: string;
  tone?: "current" | "light" | "dark";
}) {
  const color =
    tone === "light"
      ? "text-white"
      : tone === "dark"
        ? "text-ink"
        : "text-current";

  return (
    <svg
      className={`android-progress shrink-0 ${color} ${className}`}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden
    >
      <circle
        cx="24"
        cy="24"
        r="20"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="3.5"
      />
      <circle
        className="android-progress-head"
        cx="24"
        cy="24"
        r="20"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Keeps control stable while busy. Link CTAs (cta-link*) use a running underline;
 * solid buttons use a centered spinner.
 */
export function BusyContent({
  busy,
  children,
  className = "",
  spinnerClassName = "h-5 w-5",
  tone = "current",
  variant = "auto",
}: {
  busy: boolean;
  children: ReactNode;
  className?: string;
  spinnerClassName?: string;
  tone?: "current" | "light" | "dark";
  /** auto = underline when parent is .cta-link* */
  variant?: "auto" | "spinner" | "underline";
}) {
  return (
    <BusyContentInner
      busy={busy}
      className={className}
      spinnerClassName={spinnerClassName}
      tone={tone}
      variant={variant}
    >
      {children}
    </BusyContentInner>
  );
}

function BusyContentInner({
  busy,
  children,
  className = "",
  spinnerClassName = "h-5 w-5",
  tone = "current",
  variant = "auto",
}: {
  busy: boolean;
  children: ReactNode;
  className?: string;
  spinnerClassName?: string;
  tone?: "current" | "light" | "dark";
  variant?: "auto" | "spinner" | "underline";
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [underline, setUnderline] = useState(variant === "underline");

  useEffect(() => {
    if (variant !== "auto") {
      setUnderline(variant === "underline");
      return;
    }
    const parent = ref.current?.parentElement;
    if (!parent) return;
    setUnderline(isLinkCta(parent));
  }, [variant]);

  if (underline) {
    return (
      <span
        ref={ref}
        className={`inline-flex max-w-full items-center justify-center gap-2 transition-opacity duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
          busy ? "opacity-55" : "opacity-100"
        } ${className}`}
        aria-busy={busy || undefined}
        data-busy={busy ? "true" : undefined}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      ref={ref}
      className={`relative inline-flex max-w-full items-center justify-center ${className}`}
      aria-busy={busy || undefined}
      data-busy={busy ? "true" : undefined}
    >
      <span
        className={`inline-flex max-w-full items-center justify-center gap-2 transition-opacity duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
          busy ? "invisible opacity-0" : "opacity-100"
        }`}
      >
        {children}
      </span>
      {busy ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center android-busy-enter">
          <Spinner className={spinnerClassName} tone={tone} />
        </span>
      ) : null}
    </span>
  );
}

export default function Loader({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 ${className}`}
    >
      <div className="liquid-loader-disc">
        <Spinner className="h-7 w-7" tone="dark" />
      </div>
      <p className="text-[10px] uppercase tracking-[0.22em] text-muted">
        Loading…
      </p>
    </div>
  );
}

function isLinkCta(el: HTMLElement) {
  return (
    el.classList.contains("cta-link") ||
    el.classList.contains("cta-link-muted") ||
    el.classList.contains("cta-link-on-dark") ||
    el.classList.contains("account-tab-link")
  );
}

function findLinkCta(el: HTMLElement): HTMLElement | null {
  if (isLinkCta(el)) return el;
  const nested = el.querySelector(
    ":scope .cta-link, :scope .cta-link-muted, :scope .cta-link-on-dark",
  );
  return nested instanceof HTMLElement ? nested : null;
}

function spinnerToneForElement(el: HTMLElement): "light" | "dark" {
  if (
    el.classList.contains("cta-link-on-dark") ||
    el.classList.contains("btn-primary") ||
    el.classList.contains("btn-modal-primary") ||
    el.classList.contains("btn-ink") ||
    el.classList.contains("btn-on-photo")
  ) {
    return "light";
  }
  return "dark";
}

function spinnerMarkup(tone: "light" | "dark", className = "h-4 w-4") {
  const color =
    tone === "light" ? "text-white" : "text-ink";
  return `<svg class="android-progress shrink-0 ${color} ${className}" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="20" stroke="currentColor" stroke-opacity="0.22" stroke-width="3.5"/><circle class="android-progress-head" cx="24" cy="24" r="20" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>`;
}

let routeBusyTarget: HTMLElement | null = null;

/** Top bar only — no inline spinner / underline on the clicked control (logo, etc.). */
export const ROUTE_PROGRESS_BAR_ONLY_ATTR = "data-route-progress-bar-only";

/** Fired when a control starts waiting on a client navigation. */
export const ROUTE_BUSY_START_EVENT = "yyekah:route-busy-start";

/** Fired when the destination page shell has mounted. */
export const ROUTE_COMMITTED_EVENT = "yyekah:route-committed";

/** Nav ink logo: start looping, finish to sharp, or snap off (back). */
export const NAV_LOGO_EVENT = "yyekah:nav-logo";
export type NavLogoPhase = "start" | "finish" | "abort";

export function dispatchNavLogo(phase: NavLogoPhase) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(NAV_LOGO_EVENT, { detail: { phase } }),
  );
}

export function isRouteProgressBarOnly(el: HTMLElement) {
  return (
    el.hasAttribute(ROUTE_PROGRESS_BAR_ONLY_ATTR) ||
    el.closest(`[${ROUTE_PROGRESS_BAR_ONLY_ATTR}]`) !== null
  );
}

/** Inline spinner on the clicked nav control — no full-page overlay. */
export function clearRouteBusyTarget() {
  if (!routeBusyTarget) return;
  routeBusyTarget.removeAttribute("data-route-busy");
  routeBusyTarget.removeAttribute("aria-busy");
  routeBusyTarget.classList.remove("route-busy-active");
  routeBusyTarget.querySelector(".route-busy-spinner")?.remove();
  routeBusyTarget = null;
}

export function setRouteBusyTarget(el: HTMLElement) {
  const cta = findLinkCta(el);
  const target = cta ?? el;
  clearRouteBusyTarget();
  routeBusyTarget = target;
  target.setAttribute("data-route-busy", "true");
  target.setAttribute("aria-busy", "true");
  target.classList.add("route-busy-active");

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ROUTE_BUSY_START_EVENT));
  }

  if (cta) return;

  const isButton =
    el.classList.contains("btn-primary") ||
    el.classList.contains("btn-modal-primary") ||
    el.classList.contains("btn-ink") ||
    el.classList.contains("btn-outline");
  const spinnerSize = isButton ? "h-5 w-5" : "h-4 w-4";
  const span = document.createElement("span");
  span.className = "route-busy-spinner android-busy-enter";
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = spinnerMarkup(spinnerToneForElement(el), spinnerSize);
  el.appendChild(span);
}
