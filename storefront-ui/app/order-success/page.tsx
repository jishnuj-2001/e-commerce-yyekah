"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/** Legacy path — forwards to /order-confirmation */
export default function OrderSuccessRedirect() {
  return (
    <Suspense fallback={null}>
      <Redirect />
    </Suspense>
  );
}

function Redirect() {
  const router = useRouter();
  const params = useSearchParams();
  const orderId = params.get("order_id");

  useEffect(() => {
    const qs = orderId
      ? `?order_id=${encodeURIComponent(orderId)}`
      : "";
    router.replace(`/order-confirmation${qs}`);
  }, [orderId, router]);

  return (
    <main className="container-site py-24 text-center text-sm text-muted">
      Taking you to your confirmation…
    </main>
  );
}
