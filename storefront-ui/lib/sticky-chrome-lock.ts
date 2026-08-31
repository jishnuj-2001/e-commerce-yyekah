/**
 * Scroll lock for drawers and mobile nav.
 * Header + announcement stay fixed — no padding shift; overlays sit above at z-110.
 */

let lockCount = 0;
let savedHtmlOverflow = "";
let savedBodyOverflow = "";

/** Panel slide/fade — matches drawer + mobile nav CSS */
export const PANEL_EXIT_MS = 320;

export function lockStickyChromeScroll() {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

function finishUnlock() {
  if (typeof document === "undefined") return;
  document.documentElement.style.overflow = savedHtmlOverflow;
  document.body.style.overflow = savedBodyOverflow;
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
