"use client";

import { useEffect, useState, type CSSProperties } from "react";

/**
 * Phone drawer height: ~88dvh with keyboard closed; when the keyboard
 * opens, fill the visual viewport above it.
 */
export function usePhoneSheetViewport(active: boolean): {
  panelStyle?: CSSProperties;
  rootStyle?: CSSProperties;
} {
  const [panelStyle, setPanelStyle] = useState<CSSProperties>();
  const [rootStyle, setRootStyle] = useState<CSSProperties>();

  useEffect(() => {
    if (!active || typeof window === "undefined") {
      setPanelStyle(undefined);
      setRootStyle(undefined);
      return;
    }

    const mq = window.matchMedia("(max-width: 639px)");
    const vv = window.visualViewport;

    const sync = () => {
      if (!mq.matches) {
        setPanelStyle(undefined);
        setRootStyle(undefined);
        return;
      }
      const layoutH = window.innerHeight;
      const visH = vv?.height ?? layoutH;
      const offsetTop = vv?.offsetTop ?? 0;
      const keyboardInset = Math.max(0, layoutH - offsetTop - visH);
      const keyboardOpen = keyboardInset > 48;
      const sheetH = keyboardOpen
        ? visH
        : Math.min(visH, layoutH * 0.88);
      setPanelStyle({
        height: `${sheetH}px`,
        minHeight: `${sheetH}px`,
        maxHeight: `${sheetH}px`,
      });
      setRootStyle(keyboardOpen ? { paddingBottom: `${keyboardInset}px` } : undefined);
    };

    sync();
    mq.addEventListener("change", sync);
    vv?.addEventListener("resize", sync);
    vv?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      mq.removeEventListener("change", sync);
      vv?.removeEventListener("resize", sync);
      vv?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [active]);

  return { panelStyle, rootStyle };
}
