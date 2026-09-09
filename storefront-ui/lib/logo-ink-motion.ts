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
