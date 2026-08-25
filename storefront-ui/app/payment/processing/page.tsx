"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import PaymentBridge, {
  type PaymentBridgeStage,
} from "@/components/payment-bridge";
import { PostPaymentShell } from "@/components/checkout-stepper";
import {
  OrderConfirmationDetails,
  pendingToConfirmed,
} from "@/components/order-confirmation-details";
import { Spinner } from "@/components/loader";
import {
  confirmRazorpayPayment,
  fetchOrder,
} from "@/lib/checkout-api";
import {
  clearPendingPayment,
  readLastOrderEmail,
  readPendingPayment,
  saveConfirmedOrder,
  type ConfirmedOrder,
} from "@/lib/last-order";

const POLL_MS = 1200;
const TIMEOUT_MS = 60_000;
const MIN_PENDING_MS = 350;
const SUCCESS_HOLD_MS = 700;

const PAID_STATUSES = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
]);

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function PaymentProcessingPage() {
  return (
    <Suspense
      fallback={
        <main className="container-site flex min-h-[60vh] items-center justify-center py-24">
          <Spinner className="h-6 w-6" />
        </main>
      }
    >
      <Content />
    </Suspense>
  );
}

function Content() {
  const router = useRouter();
  const params = useSearchParams();
  const orderId = params.get("order_id") || "";
  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState<PaymentBridgeStage>("pending");
  const [subOverride, setSubOverride] = useState<string | undefined>();
  const [previewOrder, setPreviewOrder] = useState<ConfirmedOrder | null>(() => {
    const pending = readPendingPayment(orderId || undefined);
    return pending ? pendingToConfirmed(pending) : null;
  });

  useEffect(() => {
    if (!orderId) return;

    const pending = readPendingPayment(orderId);
    if (pending) {
      setPreviewOrder(pendingToConfirmed(pending));
    }
    const email = pending?.email || readLastOrderEmail();
    let cancelled = false;
    const startedAt = Date.now();
    setStage("pending");
    setSubOverride(undefined);

    async function settleBackup() {
      if (!pending?.razorpay) return;
      try {
        await confirmRazorpayPayment({
          razorpayOrderId: pending.razorpay.orderId,
          razorpayPaymentId: pending.razorpay.paymentId,
          razorpaySignature: pending.razorpay.signature,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not confirm payment";
        setSubOverride(msg);
      }
    }

    async function persistPaid(status: string) {
      if (pending) {
        saveConfirmedOrder({
          orderNumber: pending.orderNumber,
          email: pending.email,
          status,
          totalPaise: pending.totalPaise,
          items: pending.items,
          shipping: pending.shipping,
        });
      } else {
        try {
          const remote = await fetchOrder(orderId, email);
          saveConfirmedOrder({
            orderNumber: remote.orderNumber,
            email: remote.email,
            status: remote.status,
            totalPaise: remote.totalPaise,
            subtotalPaise: remote.subtotalPaise,
            shippingPaise: remote.shippingPaise,
            discountPaise: remote.discountPaise,
            items: remote.items,
            shipping: remote.shipping,
          });
        } catch {
          /* confirmation page may still load by order_id */
        }
      }
      clearPendingPayment();
    }

    async function runSuccessSequence(status: string) {
      const elapsed = Date.now() - startedAt;
      const pendingWait = Math.max(0, MIN_PENDING_MS - elapsed);
      if (pendingWait > 0) await sleep(pendingWait);
      if (cancelled) return;

      await persistPaid(status);
      if (cancelled) return;

      setStage("placed");
      setSubOverride(
        orderId ? `Order ${orderId}` : "Taking you to your receipt…",
      );
      await sleep(SUCCESS_HOLD_MS);
      if (cancelled) return;

      router.replace(
        `/order-confirmation?order_id=${encodeURIComponent(orderId)}`,
      );
    }

    void settleBackup();

    const tick = async () => {
      if (cancelled) return;
      try {
        const order = await fetchOrder(orderId, email);
        if (PAID_STATUSES.has(order.status)) {
          await runSuccessSequence(order.status);
          return;
        }
        if (order.status === "CANCELLED" || order.status === "FAILED_PAYMENT") {
          clearPendingPayment();
          setStage("failed");
          return;
        }
        setSubOverride(`Order ${orderId} · waiting for confirmation`);
      } catch (e) {
        if ((e as Error).message === "Unauthorized") {
          router.replace("/");
          return;
        }
        setSubOverride("Waiting for payment confirmation…");
      }

      if (Date.now() - startedAt > TIMEOUT_MS) {
        setStage("timeout");
        return;
      }
      window.setTimeout(() => void tick(), POLL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
    };
  }, [orderId, router, attempt]);

  if (!orderId) {
    return (
      <main className="container-site py-24 text-center">
        <h1 className="font-serif text-3xl">Missing order</h1>
        <button
          type="button"
          className="btn-primary mt-8"
          onClick={() => router.push("/cart")}
        >
          Back to bag
        </button>
      </main>
    );
  }

  return (
    <main className="page-handoff-enter">
      <PostPaymentShell step={3}>
        <PaymentBridge
          stage={stage}
          orderId={orderId}
          subOverride={subOverride}
          onRetry={
            stage === "timeout" || stage === "failed"
              ? () => setAttempt((n) => n + 1)
              : undefined
          }
          onAccount={
            stage === "timeout" || stage === "failed"
              ? () => router.push("/account")
              : undefined
          }
        />
        {(stage === "failed" || stage === "timeout") && previewOrder ? (
          <OrderConfirmationDetails order={previewOrder} timeline={[]} />
        ) : null}
        {(stage === "failed" || stage === "timeout") && (
          <div className="mt-6 text-center">
            <Link href="/checkout" className="text-xs text-terracotta underline">
              Return to checkout
            </Link>
          </div>
        )}
      </PostPaymentShell>
    </main>
  );
}
