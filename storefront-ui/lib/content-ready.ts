/** Wait until images/videos in `root` have a frame, or `timeoutMs`. */
export function waitForContent(root: HTMLElement, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve) => {
    const started = performance.now();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(failsafe);
      mo.disconnect();
      root.removeEventListener("load", check, true);
      root.removeEventListener("loadeddata", check, true);
      root.removeEventListener("error", check, true);
      resolve();
    };
    const failsafe = window.setTimeout(finish, timeoutMs);

    const pending = () => {
      const nodes = [...root.querySelectorAll("img, video")];
      if (!nodes.length) return performance.now() - started < 280;
      return nodes.some((el) => {
        if (el instanceof HTMLImageElement) {
          return !(el.complete && el.naturalWidth > 0);
        }
        if (el instanceof HTMLVideoElement) {
          return el.readyState < 2;
        }
        return false;
      });
    };

    const check = () => {
      if (!pending()) finish();
    };

    const mo = new MutationObserver(check);
    mo.observe(root, { childList: true, subtree: true });
    root.addEventListener("load", check, true);
    root.addEventListener("loadeddata", check, true);
    root.addEventListener("error", check, true);
    check();
  });
}
