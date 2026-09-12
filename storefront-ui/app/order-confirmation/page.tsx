"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PostPaymentShell } from "@/components/checkout-stepper";
import PaymentBridge from "@/components/payment-bridge";
import { OrderConfirmationDetails } from "@/components/order-confirmation-details";
import { fetchMyOrder, type CustomerOrder } from "@/lib/customer-api";
import {
  clearPendingPayment,
  readOrderPaidHint,
  type ConfirmedOrder,
} from "@/lib/last-order";
import DocumentTitle from "@/components/document-title";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { OrderConfirmationPageSkeleton } from "@/components/skeletons";
import AuthGate from "@/components/auth-gate";
import Presence from "@/components/presence";

const POLL_MS = 1500;
const TIMEOUT_MS = 45_000;

const PAID_STATUSES = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "PARTIALLY_SHIPPED",
  "DELIVERED",
]);

export default function OrderConfirmationPage() {
  return (
    <Suspense fallback={<OrderConfirmationPageSkeleton />}>
      <Content />
    </Suspense>
  );
}

function fromMyOrder(remote: CustomerOrder): ConfirmedOrder {
  return {
    orderNumber: remote.orderNumber,
    email: remote.email,
    status: remote.status,
    createdAt: remote.createdAt,
    paymentLabel: remote.paymentLabel,
    totalPaise: remote.totalPaise,
    subtotalPaise: remote.subtotalPaise,
    shippingPaise: remote.shippingPaise,
    shippingListPaise: remote.shippingListPaise,
    shippingDiscountPaise: remote.shippingDiscountPaise,
    discountPaise: remote.discountPaise,
    couponCode: remote.couponCode,
    invoiceUrl: remote.invoiceUrl,
    estimatedDeliveryDays: remote.estimatedDeliveryDays ?? null,
    packs: remote.packs,
    timeline: remote.timeline,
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

function Content() {
  const router = useRouter();
  const orderId = useSearchParams().get("order_id") || "";
  const ready = useAuthStore((s) => s.ready);
  const userId = useAuthStore((s) => s.user?.id);
  const openLogin = useUiStore((s) => s.openLogin);
  const setPendingAfterLogin = useUiStore((s) => s.setPendingAfterLogin);

  const [order, setOrder] = useState<ConfirmedOrder | null>(null);
  const [hydratedFromApi, setHydratedFromApi] = useState(false);
  const [confirming, setConfirming] = useState(
    () => !readOrderPaidHint(orderId),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;

    if (!orderId) {
      router.replace("/");
      return;
    }

    if (!userId) {
      setPendingAfterLogin(() => {
        router.replace(
          `/order-confirmation?order_id=${encodeURIComponent(orderId)}`,
        );
      });
      openLogin();
      return;
    }

    // Drop any legacy PII session dump from older builds
    clearPendingPayment();

    let cancelled = false;
    const startedAt = Date.now();

    const tick = async () => {
      if (cancelled) return;
      try {
        const next = fromMyOrder(await fetchMyOrder(orderId));
        setOrder(next);
        setHydratedFromApi(true);
        setError(null);
        if (next.status && PAID_STATUSES.has(next.status)) {
          setConfirming(false);
          return;
        }
        if (next.status === "CANCELLED" || next.status === "FAILED_PAYMENT") {
          setConfirming(false);
          return;
        }
      } catch (e) {
        const msg = (e as Error).message || "";
        if (msg === "Unauthorized" || /unauthor/i.test(msg)) {
          setPendingAfterLogin(() => {
            router.replace(
              `/order-confirmation?order_id=${encodeURIComponent(orderId)}`,
            );
          });
          openLogin();
          return;
        }
        if (/not found/i.test(msg)) {
          setOrder(null);
          setError("This order isn’t available on this account.");
          setHydratedFromApi(true);
          setConfirming(false);
          return;
        }
        if (Date.now() - startedAt >= TIMEOUT_MS) {
          setConfirming(false);
          setError("Could not load this order");
          setHydratedFromApi(true);
          return;
        }
      }

      if (Date.now() - startedAt >= TIMEOUT_MS) {
        setConfirming(false);
        if (!order) setError("Could not load this order");
        setHydratedFromApi(true);
        return;
      }

      window.setTimeout(() => void tick(), POLL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poll once per orderId/auth
  }, [orderId, ready, userId, router, openLogin, setPendingAfterLogin]);

  const statusPaid = Boolean(order?.status && PAID_STATUSES.has(order.status));
  const failedStatus =
    order?.status === "CANCELLED" || order?.status === "FAILED_PAYMENT";
  const waiting = confirming && !statusPaid && !failedStatus;
  const showDetails = statusPaid && hydratedFromApi && Boolean(order);

  if (!ready || !userId) {
    return (
      <main>
        <AuthGate
          title="Sign in"
          description="Sign in to view this order confirmation — same account you used at checkout."
        />
      </main>
    );
  }

  if (error && !order) {
    return (
      <main className="overflow-x-clip">
        <DocumentTitle title="Order · YYEKAH" />
        <PostPaymentShell step={3}>
          <PaymentBridge
            stage="timeout"
            orderId={orderId}
            subOverride={error}
            onAccount={() => router.push("/account?tab=orders")}
          />
        </PostPaymentShell>
      </main>
    );
  }

  return (
    <main className="overflow-x-clip">
      <DocumentTitle
        title={
          order?.orderNumber
            ? `Order ${order.orderNumber} · YYEKAH`
            : "Order confirmed · YYEKAH"
        }
      />
      <PostPaymentShell step={3} wide={showDetails || (!waiting && !failedStatus)}>
        <Presence
          childKey={waiting ? "wait" : failedStatus ? "fail" : "ok"}
          variant="fade-up"
          mode="wait"
        >
        {waiting || failedStatus ? (
          <PaymentBridge
            stage={failedStatus ? "failed" : "pending"}
            orderId={order?.orderNumber || orderId}
            subOverride={
              waiting
                ? "We're confirming your payment — this usually takes a moment."
                : "This order was cancelled or payment did not complete."
            }
            onAccount={
              failedStatus
                ? () => router.push("/account?tab=orders")
                : undefined
            }
          />
        ) : null}

        {showDetails && order ? (
          <OrderConfirmationDetails order={order} />
        ) : !waiting && !failedStatus ? (
          <OrderConfirmationDetails loading animate={false} />
        ) : null}

        {!waiting && !failedStatus ? (
          <div className="order-details-enter mt-8 flex flex-col items-stretch gap-3 sm:mt-10 sm:flex-row sm:justify-center">
            {order?.orderNumber ? (
              <Link
                href={`/account/orders/${encodeURIComponent(order.orderNumber)}`}
                className="cta-link text-center"
              >
                View order
              </Link>
            ) : null}
            <button
              type="button"
              className="cta-link-muted"
              onClick={() => router.push("/shop")}
            >
              Continue shopping
            </button>
          </div>
        ) : null}
        </Presence>
      </PostPaymentShell>
    </main>
  );
}
