"use client";

import { useEffect } from "react";
import { fetchBootstrap } from "@/lib/customer-api";
import { sanitizeBrandHex } from "@/lib/brand-tokens";

/** Applies Settings → General brand colors to CSS variables. */
export default function BrandTheme() {
  useEffect(() => {
    let cancelled = false;
    void fetchBootstrap()
      .then((boot) => {
        if (cancelled || !boot) return;
        const root = document.documentElement;
        const bg = sanitizeBrandHex(boot.brandBackground);
        const accent = sanitizeBrandHex(boot.brandAccent);
        if (bg) {
          root.style.setProperty("--paper", bg);
          root.style.setProperty("--background", bg);
        }
        if (accent) {
          root.style.setProperty("--sage", accent);
        }
      })
      .catch(() => {
        /* keep CSS defaults */
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
