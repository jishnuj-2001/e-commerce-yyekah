"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LegacySupportRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const qs = new URLSearchParams();
    const ticket = searchParams.get("ticket");
    const queue = searchParams.get("queue");
    if (ticket) qs.set("ticket", ticket);
    if (queue) qs.set("queue", queue);
    const q = qs.toString();
    router.replace(q ? `/experience/support?${q}` : "/experience/support");
  }, [router, searchParams]);

  return null;
}

export default function LegacySupportPage() {
  return (
    <Suspense fallback={null}>
      <LegacySupportRedirect />
    </Suspense>
  );
}
