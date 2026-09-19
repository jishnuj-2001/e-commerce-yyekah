"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PostPaymentShell } from "@/components/checkout-stepper";
import PaymentBridge, {
  type PaymentBridgeStage,
} from "@/components/payment-bridge";
import { confirmRazorpayPayment, settleRazorpayPayment } from "@/lib/checkout-api";
import { fetchMyOrder } from "@/lib/customer-api";
import {
  clearPendingPayment,
  markOrderPaidHint,
  readPendingPayment,
  type ConfirmedOrder,
} from "@/lib/last-order";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import AuthGate from "@/components/auth-gate";

const POLL_MS = 1200;
const TIMEOUT_MS = 60_000;

const PAID_STATUSES = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

function fromMyOrder(remote: Awaited<ReturnType<typeof fetchMyOrder>>): ConfirmedOrder {
  return {
    orderNumber: remote.orderNumber,
    email: remote.email,
    status: remote.status,
    totalPaise: remote.totalPaise,
    subtotalPaise: remote.subtotalPaise,
    shippingPaise: remote.shippingPaise,
    shippingListPaise: remote.shippingListPaise,
    shippingDiscountPaise: remote.shippingDiscountPaise,
    discountPaise: remote.discountPaise,
    couponCode: remote.couponCode,
    estimatedDeliveryDays: remote.estimatedDeliveryDays ?? null,
    packs: remote.packs,
    timeline: remote.timeline,
    invoiceUrl: remote.invoiceUrl,
    items: remote.items,
    shipping: {
      name: remote.shippingName,
      line1: remote.shippingLine1,
      line2: remote.shippingLine2,
      city: remote.shippingCity,
      state: remote.shippingState,
      pincode: remote.shippingPincode,
    },
  };
}

export default function PaymentProcessingPage() {
  return (
    <Suspense
      fallback={
        <main>
          <PostPaymentShell step={2}>
            <PaymentBridge stage="pending" subOverride="Loading payment…" />
          </PostPaymentShell>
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
  const ready = useAuthStore((s) => s.ready);
  const userId = useAuthStore((s) => s.user?.id);
  const openLogin = useUiStore((s) => s.openLogin);
  const setPendingAfterLogin = useUiStore((s) => s.setPendingAfterLogin);
  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState<PaymentBridgeStage>("pending");
  const [subOverride, setSubOverride] = useState<string | undefined>();

  useEffect(() => {
    if (!ready) return;
    if (!orderId) return;

    if (!userId) {
      setPendingAfterLogin(() => {
        router.replace(
          `/payment/processing?order_id=${encodeURIComponent(orderId)}`,
        );
      });
      openLogin();
      return;
    }

    const pending = readPendingPayment(orderId);
    let cancelled = false;
    const startedAt = Date.now();
    setStage("pending");
    setSubOverride(undefined);

    async function settleBackup() {
      // 1) Signature confirm when Checkout handler saved Razorpay ids
      if (pending?.razorpay) {
        try {
          await confirmRazorpayPayment({
            razorpayOrderId: pending.razorpay.orderId,
            razorpayPaymentId: pending.razorpay.paymentId,
            razorpaySignature: pending.razorpay.signature,
            orderNumber: orderId,
          });
          return;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Could not confirm payment";
          setSubOverride(msg);
        }
      }
      // 2) Server asks Razorpay if payment was captured (covers webhook miss / lost session)
      try {
        await settleRazorpayPayment({ orderNumber: orderId });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Could not settle payment";
        setSubOverride((prev) => prev || msg);
      }
    }

    async function goToConfirmation() {
      if (cancelled) return;
      clearPendingPayment();
      markOrderPaidHint(orderId);
      router.replace(
        `/order-confirmation?order_id=${encodeURIComponent(orderId)}`,
      );
    }

    void settleBackup();

    const tick = async () => {
      if (cancelled) return;
      try {
        const order = fromMyOrder(await fetchMyOrder(orderId));
        if (PAID_STATUSES.has(order.status || "")) {
          await goToConfirmation();
          return;
        }
        if (order.status === "CANCELLED" || order.status === "FAILED_PAYMENT") {
          // Payment may have captured after a cancel race — settle before failing UI
          try {
            const settled = await settleRazorpayPayment({ orderNumber: orderId });
            if (settled?.ok || PAID_STATUSES.has(settled?.status || "")) {
              const again = fromMyOrder(await fetchMyOrder(orderId));
              if (PAID_STATUSES.has(again.status || "")) {
                await goToConfirmation();
                return;
              }
            }
          } catch {
            /* fall through to failed */
          }
          clearPendingPayment();
          setStage("failed");
          return;
        }
        setSubOverride(`Order ${orderId} · waiting for confirmation`);
      } catch (e) {
        const msg = (e as Error).message || "";
        if (msg === "Unauthorized" || /unauthor/i.test(msg)) {
          setPendingAfterLogin(() => {
            router.replace(
              `/payment/processing?order_id=${encodeURIComponent(orderId)}`,
            );
          });
          openLogin();
          return;
        }
        if (/not found/i.test(msg)) {
          clearPendingPayment();
          setStage("failed");
          setSubOverride("This order isn’t available on this account.");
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
  }, [
    orderId,
    router,
    attempt,
    ready,
    userId,
    openLogin,
    setPendingAfterLogin,
  ]);

  if (!orderId) {
    return (
      <main>
        <PostPaymentShell step={2}>
          <PaymentBridge
            stage="failed"
            subOverride="We could not find an order to confirm. Return to your bag and try again."
            onRetry={() => router.push("/cart")}
          />
        </PostPaymentShell>
      </main>
    );
  }

  if (!ready || !userId) {
    return (
      <main>
        <AuthGate
          title="Sign in"
          description="Sign in to confirm this payment — same account you used at checkout."
        />
      </main>
    );
  }

  if (stage === "failed" || stage === "timeout") {
    return (
      <main>
        <PostPaymentShell step={2}>
          <PaymentBridge
            stage={stage}
            orderId={orderId}
            subOverride={subOverride}
          />
          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              className="cta-link"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </button>
            <Link href="/cart" className="cta-link-muted text-center">
              Back to bag
            </Link>
          </div>
        </PostPaymentShell>
      </main>
    );
  }

  return (
    <main>
      <PostPaymentShell step={2}>
        <PaymentBridge
          stage={stage}
          orderId={orderId}
          subOverride={subOverride}
        />
      </PostPaymentShell>
    </main>
  );
}
