"use client";

import { useCallback, useState } from "react";

/** Run an async action with pending state for button feedback. */
export function useAction(minMs = 450) {
  const [pending, setPending] = useState(false);

  const run = useCallback(
    async (fn: () => void | Promise<void>) => {
      if (pending) return;
      setPending(true);
      const started = Date.now();
      try {
        await fn();
      } finally {
        const wait = Math.max(0, minMs - (Date.now() - started));
        if (wait) await new Promise((r) => setTimeout(r, wait));
        setPending(false);
      }
    },
    [pending, minMs]
  );

  return { pending, run };
}
