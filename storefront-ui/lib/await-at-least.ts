import { useEffect, useRef, useState } from "react";

export const MIN_LOAD_HOLD_MS = 400;

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Await `work` immediately; resolve at max(work, minMs). Reduced motion skips the hold. */
export async function awaitAtLeast<T>(
  work: Promise<T>,
  minMs = MIN_LOAD_HOLD_MS,
): Promise<T> {
  const started =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const result = await work;
  const hold = prefersReducedMotion() ? 0 : minMs;
  const now =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const remaining = hold - (now - started);
  if (remaining > 0) {
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, remaining);
    });
  }
  return result;
}

/** True while the first reveal should stay on skeleton. Does not hold later refetches. */
export function useMinHold(ready: boolean, minMs = MIN_LOAD_HOLD_MS): boolean {
  const started = useRef<number | null>(null);
  const firstDone = useRef(false);
  const [held, setHeld] = useState(true);

  useEffect(() => {
    if (firstDone.current) {
      setHeld(false);
      return;
    }
    if (!ready) {
      if (started.current == null) {
        started.current =
          typeof performance !== "undefined" ? performance.now() : Date.now();
      }
      setHeld(true);
      return;
    }
    const hold = prefersReducedMotion() ? 0 : minMs;
    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const remaining = hold - (now - (started.current ?? now));
    if (remaining <= 0) {
      firstDone.current = true;
      setHeld(false);
      return;
    }
    const t = window.setTimeout(() => {
      firstDone.current = true;
      setHeld(false);
    }, remaining);
    return () => window.clearTimeout(t);
  }, [ready, minMs]);

  return held && !firstDone.current;
}
