/**
 * Shared scroll lock + sticky header/announcement fade for drawers and mobile nav.
 * Chrome eases out when an overlay opens and eases back in while the overlay exits.
 */

let lockCount = 0;
let savedHtmlOverflow = "";
let savedBodyOverflow = "";
let revealUnlockTimer: number | null = null;

/** Panel slide/fade — matches drawer + mobile nav CSS */
export const PANEL_EXIT_MS = 320;

/** Sticky chrome opacity/filter transition — unlock waits for this to finish */
export const CHROME_REVEAL_MS = 380;

export function lockStickyChromeScroll() {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    const sbw = Math.max(
      0,
      window.innerWidth - document.documentElement.clientWidth,
    );
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.documentElement.classList.remove("modal-chrome-reveal");
    document.documentElement.classList.add("modal-scroll-lock");
    document.documentElement.style.setProperty(
      "--modal-sbw",
      sbw > 0 ? `${sbw}px` : "0px",
    );
  }
  lockCount += 1;
}

function finishUnlock() {
  if (typeof document === "undefined") return;
  document.documentElement.style.overflow = savedHtmlOverflow;
  document.body.style.overflow = savedBodyOverflow;
  document.documentElement.style.removeProperty("--modal-sbw");
  document.documentElement.classList.remove("modal-scroll-lock");
  document.documentElement.classList.remove("modal-chrome-reveal");
  revealUnlockTimer = null;
}

/** Clear stale html classes after HMR or aborted overlay close (lockCount must be 0). */
export function resetStaleStickyChromeDom() {
  if (typeof document === "undefined") return;
  if (lockCount > 0) return;
  if (revealUnlockTimer) {
    window.clearTimeout(revealUnlockTimer);
    revealUnlockTimer = null;
  }
  finishUnlock();
}

export function unlockStickyChromeScroll() {
  if (typeof document === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount !== 0) return;

  if (revealUnlockTimer) {
    window.clearTimeout(revealUnlockTimer);
    revealUnlockTimer = null;
  }

  const revealing = document.documentElement.classList.contains(
    "modal-chrome-reveal",
  );
  if (revealing) {
    revealUnlockTimer = window.setTimeout(finishUnlock, CHROME_REVEAL_MS);
  } else {
    finishUnlock();
  }
}

export function hideStickyChrome() {
  if (typeof document === "undefined") return;
  document.documentElement.classList.remove("modal-chrome-reveal");
}

export function beginStickyChromeReveal() {
  if (typeof document === "undefined") return;
  if (lockCount === 1) {
    document.documentElement.classList.add("modal-chrome-reveal");
  }
}
