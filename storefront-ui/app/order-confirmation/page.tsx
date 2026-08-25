"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PostPaymentShell } from "@/components/checkout-stepper";
import PaymentBridge from "@/components/payment-bridge";
import {
  OrderConfirmationDetails,
  pendingToConfirmed,
} from "@/components/order-confirmation-details";
import { fetchOrder } from "@/lib/checkout-api";
import { fetchMyOrder, type CustomerOrder } from "@/lib/customer-api";
import {
  type ConfirmedOrder,
  readConfirmedOrder,
  readLastOrderEmail,
  readPendingPayment,
  saveConfirmedOrder,
} from "@/lib/last-order";
import { buildMockTimeline } from "@/lib/mock-tracking";
import DocumentTitle from "@/components/document-title";
import { useAuthStore } from "@/store/auth";

const POLL_MS = 1500;
const TIMEOUT_MS = 45_000;

const PAID_STATUSES = new Set([
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
]);

export default function OrderConfirmationPage() {
  return (
    <Suspense
      fallback={
        <main className="container-site py-16 text-center text-sm text-muted">
          Loading your order…
        </main>
      }
    >
      <Content />
    </Suspense>
  );
}

function toCustomerShape(order: ConfirmedOrder): CustomerOrder {
  return {
    id: order.orderNumber,
    orderNumber: order.orderNumber,
    status: order.status || "PAID",
    email: order.email,
    phone: null,
    totalPaise: order.totalPaise,
    subtotalPaise: order.subtotalPaise ?? order.totalPaise,
    shippingPaise: order.shippingPaise ?? 0,
    discountPaise: order.discountPaise ?? 0,
    shippingName: order.shipping.name,
    shippingLine1: order.shipping.line1,
    shippingLine2: order.shipping.line2,
    shippingCity: order.shipping.city,
    shippingState: order.shipping.state,
    shippingPincode: order.shipping.pincode,
    trackingNumber: null,
    courier: null,
    createdAt: new Date().toISOString(),
    items: order.items,
  };
}

function toConfirmed(
  remote: Awaited<ReturnType<typeof fetchOrder>>,
): ConfirmedOrder {
  return {
    orderNumber: remote.orderNumber,
    email: remote.email,
    status: remote.status,
    totalPaise: remote.totalPaise,
    subtotalPaise: remote.subtotalPaise,
    shippingPaise: remote.shippingPaise,
    discountPaise: remote.discountPaise,
    invoiceUrl: remote.invoiceUrl,
    items: remote.items,
    shipping: remote.shipping,
  };
}

function fromMyOrder(remote: CustomerOrder): ConfirmedOrder {
  return {
    orderNumber: remote.orderNumber,
    email: remote.email,
    status: remote.status,
    totalPaise: remote.totalPaise,
    subtotalPaise: remote.subtotalPaise,
    shippingPaise: remote.shippingPaise,
    discountPaise: remote.discountPaise,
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

function initialOrder(orderId: string): ConfirmedOrder | null {
  const confirmed = readConfirmedOrder(orderId || undefined);
  if (confirmed) return confirmed;
  const pending = readPendingPayment(orderId || undefined);
  return pending ? pendingToConfirmed(pending) : null;
}

function Content() {
  const router = useRouter();
  const orderId = useSearchParams().get("order_id") || "";
  const ready = useAuthStore((s) => s.ready);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const [order, setOrder] = useState<ConfirmedOrder | null>(() =>
    initialOrder(orderId),
  );
  const [loading, setLoading] = useState(() => !initialOrder(orderId));
  const [confirming, setConfirming] = useState(() => {
    const cached = initialOrder(orderId);
    return !(cached?.status && PAID_STATUSES.has(cached.status));
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;

    if (!orderId) {
      router.replace("/");
      return;
    }

    const cached = readConfirmedOrder(orderId);
    const pending = readPendingPayment(orderId);
    const seed = cached || (pending ? pendingToConfirmed(pending) : null);
    const email = readLastOrderEmail() || seed?.email;
    const signedIn = isLoggedIn();

    if (!signedIn && !email) {
      router.replace("/");
      return;
    }

    if (seed) {
      setOrder(seed);
      setLoading(false);
    }

    if (!(seed?.status && PAID_STATUSES.has(seed.status))) {
      setConfirming(true);
    }

    let cancelled = false;
    const startedAt = Date.now();

    const applyRemote = (next: ConfirmedOrder) => {
      saveConfirmedOrder(next);
      setOrder(next);
      setError(null);
      setLoading(false);
      return next;
    };

    const loadRemote = async (): Promise<ConfirmedOrder> => {
      if (signedIn) {
        try {
          return fromMyOrder(await fetchMyOrder(orderId));
        } catch {
          if (!email) throw new Error("Order not found");
        }
      }
      return toConfirmed(await fetchOrder(orderId, email));
    };

    const tick = async () => {
      if (cancelled) return;
      try {
        const next = applyRemote(await loadRemote());
        if (next.status && PAID_STATUSES.has(next.status)) {
          setConfirming(false);
          return;
        }
        if (next.status === "CANCELLED" || next.status === "FAILED_PAYMENT") {
          setConfirming(false);
          return;
        }
      } catch (e) {
        if ((e as Error).message === "Unauthorized") {
          router.replace("/");
          return;
        }
        if (!seed) {
          router.replace("/");
          return;
        }
      }

      if (Date.now() - startedAt >= TIMEOUT_MS) {
        setConfirming(false);
        if (!seed) {
          setError("Could not load this order");
          setLoading(false);
        }
        return;
      }

      window.setTimeout(() => void tick(), POLL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
    };
  }, [orderId, ready, isLoggedIn, router]);

  const timeline = useMemo(() => {
    if (!order) return [];
    return buildMockTimeline(toCustomerShape(order)).slice(0, 5);
  }, [order]);

  const statusPaid = Boolean(order?.status && PAID_STATUSES.has(order.status));
  const waiting = confirming && !statusPaid;

  if (!ready) {
    return (
      <main className="container-site py-16 text-center text-sm text-muted">
        Loading your order…
      </main>
    );
  }

  if (error && !order) {
    return (
      <main className="container-site py-24 text-center">
        <h1 className="font-serif text-3xl">Order placed</h1>
        <p className="mt-3 text-sm text-muted">{error}</p>
        <button
          type="button"
          className="btn-primary mt-8"
          onClick={() => router.push("/shop")}
        >
          Continue shopping
        </button>
      </main>
    );
  }

  return (
    <main>
      <DocumentTitle
        title={
          order?.orderNumber
            ? `Order ${order.orderNumber} · YYEKAH`
            : "Order confirmed · YYEKAH"
        }
      />
      <PostPaymentShell step={4}>
        <PaymentBridge
          stage={waiting ? "pending" : "placed"}
          orderId={order?.orderNumber || orderId}
          subOverride={
            waiting
              ? "We're confirming your payment — this usually takes a moment."
              : undefined
          }
        />

        <OrderConfirmationDetails
          order={order}
          timeline={timeline}
          loading={loading && !order}
        />

        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            className="btn-primary"
            onClick={() => router.push("/shop")}
          >
            Continue shopping
          </button>
          {order?.orderNumber ? (
            <Link
              href={`/account/orders/${encodeURIComponent(order.orderNumber)}`}
              className="btn-outline text-center"
            >
              View order
            </Link>
          ) : null}
        </div>
      </PostPaymentShell>
    </main>
  );
}
