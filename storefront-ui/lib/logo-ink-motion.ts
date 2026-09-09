/** Keep in sync with `@keyframes nav-logo-ink` in globals.css (2.4s). */
export const NAV_LOGO_CYCLE_MS = 2400;
export const NAV_LOGO_STATIC_A_END_MS = 816;
export const NAV_LOGO_STATIC_B_START_MS = 1968;

function cyclePosition(el: HTMLElement) {
  const anim = el.getAnimations().find((a) => {
    const name =
      "animationName" in a ? String((a as CSSAnimation).animationName) : "";
    return name === "nav-logo-ink";
  });
  const t = Number(anim?.currentTime ?? 0);
  if (!Number.isFinite(t) || t < 0) return 0;
  return t % NAV_LOGO_CYCLE_MS;
}

/** 0 if the mark already matches the resting logo; else ms until that pose. */
export function msUntilLogoInkSharp(el: HTMLElement) {
  const pos = cyclePosition(el);
  if (pos <= NAV_LOGO_STATIC_A_END_MS || pos >= NAV_LOGO_STATIC_B_START_MS) {
    return 0;
  }
  return NAV_LOGO_STATIC_B_START_MS - pos;
}

/**
 * Hold remaining so the ink loop always ends on a complete cycle.
 * load 1s / cycle 2.4s → wait 1.4s (1 loop). load 3s → wait to 4.8s (2 loops).
 * Exact multiples of the cycle are already done.
 */
export function msUntilCompleteLogoLoops(elapsedMs: number) {
  const cycle = NAV_LOGO_CYCLE_MS;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return cycle;
  // Fast paint still owes one full loop. Remainder near 0 after a
  // completed cycle is treated as done (rAF jitter), not another loop.
  if (elapsedMs < 16) return cycle;
  const rem = elapsedMs % cycle;
  if (rem < 16) return 0;
  return cycle - rem;
}
