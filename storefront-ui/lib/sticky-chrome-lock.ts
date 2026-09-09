/**
 * Scroll lock for drawers and mobile nav.
 * Header is position:fixed, so html/body overflow:hidden is safe — sticky
 * chrome no longer unsticks and slides up. Drawers sit above it (z-120).
 */

const OVERLAY_CLASS = "overlay-open";

let lockCount = 0;
let savedHtmlOverflow = "";
let savedBodyOverflow = "";
let savedBodyOverscroll = "";

/** Panel slide/fade — matches drawer + mobile nav CSS */
export const PANEL_EXIT_MS = 380;

export function lockStickyChromeScroll() {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    savedBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.classList.add(OVERLAY_CLASS);
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
  }
  lockCount += 1;
}

function finishUnlock() {
  if (typeof document === "undefined") return;
  document.documentElement.classList.remove(OVERLAY_CLASS);
  document.documentElement.style.overflow = savedHtmlOverflow;
  document.body.style.overflow = savedBodyOverflow;
  document.body.style.overscrollBehavior = savedBodyOverscroll;
}

/** Clear stale overflow lock after HMR or aborted overlay close (lockCount must be 0). */
export function resetStaleStickyChromeDom() {
  if (typeof document === "undefined") return;
  if (lockCount > 0) return;
  finishUnlock();
}

export function unlockStickyChromeScroll() {
  if (typeof document === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount !== 0) return;
  finishUnlock();
}
