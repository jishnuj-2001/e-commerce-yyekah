"use client";

import { useEffect } from "react";

/** Sets the browser tab title for client-rendered routes. */
export default function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    return () => {
      document.title = prev;
    };
  }, [title]);

  return null;
}
