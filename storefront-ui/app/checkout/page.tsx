"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CheckoutStepper from "@/components/checkout-stepper";
import { formatINR } from "@/lib/format";
import {
  cancelRazorpayPayment,
  createCheckoutSession,
  fetchFulfillmentPlan,
  loadRazorpayScript,
  type FulfillmentPlan,
} from "@/lib/checkout-api";
import { fetchBootstrap, quotePromotion } from "@/lib/customer-api";
import { fetchShippingQuote } from "@/lib/shipping-quote";
import { savePendingPayment } from "@/lib/last-order";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";
import PaymentHandoff from "@/components/payment-handoff";
import { BusyContent } from "@/components/loader";
import { useCatalogProducts } from "@/lib/use-catalog";
import InlineAddressForm from "@/components/inline-address-form";
import BagOrderSummary from "@/components/bag-order-summary";
import { BagLinesSkeleton } from "@/components/skeletons";
import {
  addressFormError,
  isValidEmail,
  isValidIndianPincode,
} from "@/lib/validation";
import Link from "next/link";

const HANDOFF_MS = 280;

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stockMessageFromApi(err: unknown): string | null {
  if (err && typeof err === "object" && "code" in err) {
    const e = err as {
      code?: string;
      available?: number;
      need?: number;
      message?: string;
    };
    if (e.code === "INSUFFICIENT_STOCK") {
      const available = Number(e.available ?? 0);
      const need = Number(e.need ?? 0);
      if (available <= 0) {
        return "One size in your bag just sold out. Remove it or pick another size.";
      }
      if (need > 0) {
        return `Only ${available} left — your bag has ${need}. Update the quantity, then try again.`;
      }
      return "Not enough stock for an item in your bag. Lower the quantity and try again.";
    }
    if (
      e.code === "FULFILLMENT_UNAVAILABLE" ||
      e.code === "PLAN_STALE"
    ) {
      return (
        e.message ||
        "Some items cannot be delivered to this PIN. Adjust your bag or address."
      );
    }
  }
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const m = raw.match(
    /Insufficient stock for SKU\s+(\S+)\s+(?:at warehouse\s+)?\(need\s+(\d+),\s*available\s+(\d+)\)/i,
  );
  if (!m) {
    if (/insufficient stock/i.test(raw)) {
      return "Not enough stock for an item in your bag. Lower the quantity and try again.";
    }
    return null;
  }
  const available = Number(m[3]);
  const need = Number(m[2]);
  if (available <= 0) {
    return "One size in your bag just sold out. Remove it or pick another size.";
  }
  return `Only ${available} left — your bag has ${need}. Update the quantity, then try again.`;
}

export default function CheckoutPage() {
  const router = useRouter();
  const items = useCartStore((s) => s.items);
  const getTotal = useCartStore((s) => s.getTotal);
  const clearCart = useCartStore((s) => s.clearCart);
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const syncStockFromProducts = useCartStore((s) => s.syncStockFromProducts);
  const cartReady = useCartStore((s) => s._hasHydrated);
  const { products: catalog, loading: catalogLoading } = useCatalogProducts();
  const { coupon, applyCoupon, openLogin } = useUiStore();
  const { ready, user, isLoggedIn, refresh } = useAuthStore();
  const [couponInput, setCouponInput] = useState(coupon || "");
  const [addressId, setAddressId] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  /** True only when shopper clicked "Add new" — don't auto-close on profile refresh. */
  const addressFormIntentRef = useRef(false);
  const [email, setEmail] = useState("");
  const [freeShipMin, setFreeShipMin] = useState(1000);
  const [flatShip, setFlatShip] = useState(99);
  const [quotedListShip, setQuotedListShip] = useState<number | null>(null);
  const [quotedShip, setQuotedShip] = useState<number | null>(null);
  const [fulfillmentPlan, setFulfillmentPlan] =
    useState<FulfillmentPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const paymentInFlightRef = useRef(false);
  const stockSynced = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [discountPaise, setDiscountPaise] = useState(0);
  const [discountLabel, setDiscountLabel] = useState<string | null>(null);
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [autoApplied, setAutoApplied] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [handoffOrder, setHandoffOrder] = useState<string | null>(null);
  const [returnWindowDays, setReturnWindowDays] = useState(7);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [highlightMissing, setHighlightMissing] = useState<
    null | "email" | "address"
  >(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const deliveryAddressRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!cartReady || catalogLoading || stockSynced.current) return;
    if (!catalog.length && items.length) return;
    const result = syncStockFromProducts(catalog);
    stockSynced.current = true;
    if (result.removed) {
      toast("Some items sold out and were removed from your bag", "error");
    } else if (result.clamped) {
      toast("Quantities updated to match available stock", "error");
    } else if (result.priceChanged) {
      toast("Bag prices were updated to match the catalog", "success");
    }
  }, [
    cartReady,
    catalog,
    catalogLoading,
    items.length,
    syncStockFromProducts,
  ]);

  useEffect(() => {
    if (!cartReady || paymentInFlightRef.current) return;
    if (items.length === 0) router.replace("/cart");
  }, [cartReady, items.length, router]);

  useEffect(() => {
    if (!ready) return;
    if (!isLoggedIn()) {
      openLogin();
      return;
    }
    // Ensure addresses from /me are fresh (avoid stale empty list after login).
    void refresh().catch(() => {});
  }, [ready, isLoggedIn, openLogin, refresh]);

  useEffect(() => {
    if (!ready || !isLoggedIn()) return;
    setEmail(user?.email || "");
    const list = user?.addresses || [];
    const def = list.find((a) => a.isDefault) || list[0];
    if (def) setAddressId((prev) => prev || def.id);
    if (list.length === 0) {
      setShowAddressForm(true);
    } else if (!addressFormIntentRef.current) {
      // Saved addresses exist — show picker, not the empty create form.
      setShowAddressForm(false);
    }
    void fetchBootstrap().then((b) => {
      if (!b) return;
      setFreeShipMin(b.freeShippingMinPaise / 100);
      setFlatShip(b.flatShippingPaise / 100);
      if (b.returnWindowDays) setReturnWindowDays(b.returnWindowDays);
      if (Array.isArray(b.paymentMethods) && b.paymentMethods.length) {
        setPaymentMethods(b.paymentMethods);
      }
    });
  }, [ready, user, isLoggedIn]);

  const subtotal = getTotal();
  const subtotalPaise = Math.round(subtotal * 100);
  const discount = discountPaise / 100;
  const afterDiscount = Math.max(0, subtotal - discount);
  const afterDiscountPaise = Math.round(afterDiscount * 100);
  const addresses = user?.addresses || [];
  const address =
    addresses.find((a) => a.id === addressId) ||
    (!addressId ? addresses[0] : undefined);
  const shippingEstimate =
    quotedShip != null ? quotedShip / 100 : afterDiscount >= freeShipMin ? 0 : flatShip;
  const listShipFee =
    quotedListShip != null ? quotedListShip / 100 : flatShip;
  const total = afterDiscount + shippingEstimate;

  // Multi-pack fulfillment plan for selected address PIN
  useEffect(() => {
    let cancelled = false;
    const pin = address?.pincode?.replace(/\D/g, "").slice(0, 6);
    if (!pin || pin.length !== 6 || items.length === 0) {
      setFulfillmentPlan(null);
      setPlanError(null);
      setPlanLoading(false);
      setQuotedListShip(null);
      setQuotedShip(null);
      return;
    }
    setPlanLoading(true);
    void (async () => {
      try {
        const plan = await fetchFulfillmentPlan({
          items: items.map((i) => ({
            productId: i.productId,
            size: i.size,
            quantity: i.quantity,
          })),
          pincode: pin,
          couponCode: coupon || undefined,
        });
        if (cancelled) return;
        setFulfillmentPlan(plan);
        setPlanError(null);
        setQuotedListShip(plan.shippingListPaise);
        setQuotedShip(plan.shippingPaise);
      } catch (e) {
        if (cancelled) return;
        setFulfillmentPlan(null);
        setPlanError((e as Error).message || "Could not plan delivery");
        // Fallback flat quote
        try {
          const q = await fetchShippingQuote({
            toPin: pin,
            afterDiscountPaise,
          });
          if (!cancelled && q?.quoted) {
            setQuotedListShip(q.listPaise ?? null);
            setQuotedShip(q.chargedPaise ?? null);
          }
        } catch {
          /* ignore */
        }
      } finally {
        if (!cancelled) setPlanLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    address?.pincode,
    afterDiscountPaise,
    items,
    coupon,
  ]);

  // One coupon max: explicit code from store, otherwise best auto-apply from API
  useEffect(() => {
    let cancelled = false;
    if (subtotalPaise <= 0) {
      setDiscountPaise(0);
      setDiscountLabel(null);
      setAppliedCode(null);
      setAutoApplied(false);
      return;
    }
    void (async () => {
      try {
        const q = await quotePromotion(subtotalPaise, coupon);
        if (cancelled) return;
        setDiscountPaise(q.discountPaise);
        setDiscountLabel(q.label || q.code);
        setAppliedCode(q.discountPaise > 0 ? q.code : null);
        setAutoApplied(Boolean(q.autoApplied && q.discountPaise > 0));
        setCouponError(null);
      } catch (e) {
        if (cancelled) return;
        setDiscountPaise(0);
        setDiscountLabel(null);
        setAppliedCode(null);
        setAutoApplied(false);
        if (coupon) setCouponError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subtotalPaise, coupon]);

  async function applyCouponCode(code: string) {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      applyCoupon(null);
      setCouponInput("");
      setCouponError(null);
      return;
    }
    try {
      const q = await quotePromotion(subtotalPaise, trimmed);
      applyCoupon(trimmed);
      setDiscountPaise(q.discountPaise);
      setDiscountLabel(q.label || trimmed);
      setAppliedCode(q.discountPaise > 0 ? q.code : null);
      setAutoApplied(Boolean(q.autoApplied && q.discountPaise > 0));
      setCouponError(null);
      toast(
        q.discountPaise
          ? `${trimmed} · saved ${formatINR(q.discountPaise / 100)}`
          : `${trimmed} applied`,
      );
    } catch (e) {
      setCouponError((e as Error).message);
      toast((e as Error).message, "error");
    }
  }

  function removeCoupon() {
    applyCoupon(null);
    setCouponInput("");
    setCouponError(null);
  }

  if (handoffOrder) {
    return (
      <main>
        <PaymentHandoff orderNumber={handoffOrder} />
      </main>
    );
  }

  if (!cartReady) {
    return (
      <main className="container-site py-6 md:py-8">
        <BagLinesSkeleton />
      </main>
    );
  }

  if (items.length === 0) {
    // After payment we clear the bag before navigating — keep the handoff,
    // never flash an empty bag mid-checkout.
    if (paymentInFlightRef.current) {
      return (
        <main>
          <PaymentHandoff />
        </main>
      );
    }
    return (
      <main className="container-site py-6 md:py-8">
        <BagLinesSkeleton rows={2} />
      </main>
    );
  }

  if (!ready || !user) {
    return (
      <main className="container-site py-24 text-center">
        <h1 className="font-serif text-3xl">Sign in to checkout</h1>
        <p className="mt-2 text-sm text-muted">
          Your bag is saved — sign in to continue.
        </p>
        <button type="button" className="btn-primary mt-6" onClick={openLogin}>
          Sign in
        </button>
      </main>
    );
  }

  const orderEmail = email.trim();
  const emailReady = isValidEmail(orderEmail);
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  function scrollToDelivery() {
    // Highlight saved addresses — do not force the empty "create address" form.
    if (addresses.length === 0) {
      addressFormIntentRef.current = false;
      setShowAddressForm(true);
    } else {
      addressFormIntentRef.current = false;
      setShowAddressForm(false);
    }
    window.setTimeout(() => {
      deliveryAddressRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 0);
  }

  async function placeOrder() {
    if (!items.length) {
      setError("Your bag is empty");
      return;
    }
    if (!address) {
      setHighlightMissing("address");
      setError("Add a delivery address below to continue");
      scrollToDelivery();
      return;
    }
    const addressErr = addressFormError({
      fullName: address.fullName,
      phone: address.phone,
      addressLine1: address.addressLine1,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
    });
    if (addressErr) {
      setHighlightMissing("address");
      setError(addressErr);
      scrollToDelivery();
      return;
    }
    if (!isValidIndianPincode(address.pincode)) {
      setHighlightMissing("address");
      setError("Enter a valid 6-digit PIN code");
      scrollToDelivery();
      return;
    }
    if (!emailReady) {
      setHighlightMissing("email");
      setError("Enter a valid email for order updates");
      window.setTimeout(() => {
        emailInputRef.current?.focus();
        emailInputRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 0);
      return;
    }
    if (planLoading) {
      setError("Still checking delivery for your PIN — try again in a moment");
      return;
    }
    if (planError) {
      setError(planError);
      return;
    }
    if (!fulfillmentPlan) {
      setError("Could not plan delivery — check your address PIN");
      scrollToDelivery();
      return;
    }
    if (!fulfillmentPlan.canCheckout) {
      setError(
        fulfillmentPlan.message ||
          "Some items cannot be delivered — adjust your bag",
      );
      return;
    }
    setHighlightMissing(null);
    setLoading(true);
    paymentInFlightRef.current = true;
    setError(null);
    try {
      const session = await createCheckoutSession({
        items: items.map((item) => ({
          productId: item.productId,
          size: item.size,
          quantity: item.quantity,
        })),
        email: orderEmail,
        phone: address.phone,
        couponCode: coupon || undefined,
        shipping: {
          name: address.fullName,
          line1: address.addressLine1,
          line2: address.addressLine2 || undefined,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
        },
      });

      if (session.mockPaid) {
        savePendingPayment({
          orderNumber: session.order.orderNumber,
        });
        setHandoffOrder(session.order.orderNumber);
        clearCart();
        await sleep(HANDOFF_MS);
        router.replace(
          `/payment/processing?order_id=${encodeURIComponent(session.order.orderNumber)}`,
        );
        return;
      }

      const readyRz = await loadRazorpayScript();
      if (!readyRz || !window.Razorpay || !session.razorpay.keyId) {
        await cancelRazorpayPayment({
          orderNumber: session.order.orderNumber,
          razorpayOrderId: session.razorpay?.orderId,
        }).catch(() => undefined);
        throw new Error("Unable to load Razorpay Checkout");
      }

      const rz = session.razorpay;
      const orderNumber = session.order.orderNumber;
      savePendingPayment({ orderNumber });
      router.prefetch(
        `/payment/processing?order_id=${encodeURIComponent(orderNumber)}`,
      );

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const releaseHold = async (reason: string) => {
          try {
            await cancelRazorpayPayment({
              razorpayOrderId: rz.orderId,
              orderNumber,
            });
          } catch {
            /* already released or paid */
          }
          toast(reason);
        };

        const rzp = new window.Razorpay!({
          key: rz.keyId,
          amount: rz.amount,
          currency: rz.currency,
          name: "YYEKAH",
          description: `Order ${orderNumber}`,
          order_id: rz.orderId,
          prefill: { email: orderEmail, contact: address.phone },
          // No theme override — keep Razorpay’s default Checkout UI
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              savePendingPayment({
                orderNumber,
                razorpay: {
                  orderId: response.razorpay_order_id,
                  paymentId: response.razorpay_payment_id,
                  signature: response.razorpay_signature,
                },
              });
              settled = true;
              setHandoffOrder(orderNumber);
              clearCart();
              await sleep(HANDOFF_MS);
              router.replace(
                `/payment/processing?order_id=${encodeURIComponent(orderNumber)}`,
              );
              resolve();
            } catch (e) {
              settled = true;
              reject(e);
            }
          },
          modal: {
            ondismiss: () => {
              if (settled) return;
              void releaseHold("Payment cancelled — your bag is unchanged").then(
                () => {
                  settled = true;
                  reject(new Error("Payment cancelled"));
                },
              );
            },
          },
        });
        rzp.on("payment.failed", (response: unknown) => {
          if (settled) return;
          const failed = response as {
            error?: { description?: string; reason?: string };
          };
          const detail =
            failed?.error?.description ||
            failed?.error?.reason ||
            "Payment failed";
          void releaseHold(
            `${detail}. If you use an ad blocker, allow Razorpay / checkout.razorpay.com and try again.`,
          ).then(() => {
            settled = true;
            reject(new Error(detail));
          });
        });
        rzp.open();
      });
    } catch (e) {
      paymentInFlightRef.current = false;
      const raw = (e as Error).message || "Checkout failed";
      if (raw === "Payment cancelled") return;

      const stockMsg = stockMessageFromApi(e);
      if (stockMsg) {
        toast(stockMsg, "error");
        setError("stock");
        return;
      }
      const blockedHint =
        /blocked|network|failed to fetch|load razorpay/i.test(raw)
          ? " Disable ad blockers for checkout.razorpay.com, then retry."
          : "";
      toast(`${raw}${blockedHint}`, "error");
      setError(raw);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <main className="container-site py-8 md:py-12">
      <div className="stagger-children">
      <CheckoutStepper current={1} />
      <h1 className="mb-2 font-serif text-3xl md:text-4xl">Your bag</h1>
      <p className="mb-8 text-sm text-muted">
        Review items, apply an offer, confirm delivery — then pay once.
      </p>
      <div className="grid gap-8 lg:grid-cols-3 lg:gap-10">
        <div className="space-y-8 lg:col-span-2">
          <section className="border border-line bg-white p-5 md:p-6">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-2xl">Items</h2>
              <p className="text-xs text-muted">
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </p>
            </div>
            <ul className="divide-y divide-cream-dark">
              {items.map((item) => {
                const available =
                  item.product.stock?.[item.size] ?? Number.POSITIVE_INFINITY;
                const atMax =
                  Number.isFinite(available) && item.quantity >= available;
                return (
                  <li
                    key={`${item.productId}-${item.size}`}
                    className="flex gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <Link
                      href={`/product/${item.productId}`}
                      className="relative h-20 w-14 shrink-0 overflow-hidden bg-cream-muted"
                    >
                      {item.product.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.product.images[0]}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/product/${item.productId}`}
                            className="font-medium leading-snug hover:text-terracotta"
                          >
                            {item.product.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted">
                            {item.product.color} · Size {item.size}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="text-muted hover:text-terracotta"
                          aria-label="Remove"
                          onClick={() => {
                            removeItem(item.productId, item.size);
                            toast("Removed from bag");
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center border border-line">
                          <button
                            type="button"
                            className="px-2.5 py-1 text-sm disabled:opacity-40"
                            disabled={item.quantity <= 1}
                            onClick={() =>
                              updateQuantity(
                                item.productId,
                                item.size,
                                item.quantity - 1,
                              )
                            }
                          >
                            −
                          </button>
                          <span className="min-w-[1.5rem] text-center text-sm tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            className="px-2.5 py-1 text-sm disabled:opacity-40"
                            disabled={atMax}
                            onClick={() =>
                              updateQuantity(
                                item.productId,
                                item.size,
                                item.quantity + 1,
                              )
                            }
                          >
                            +
                          </button>
                        </div>
                        <p className="font-serif text-terracotta">
                          {formatINR(item.product.price * item.quantity)}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            className={`border border-line bg-white p-5 md:p-6 ${
              highlightMissing === "email" ? "ring-2 ring-terracotta/30" : ""
            }`}
          >
            <h2 className="font-serif text-2xl">Contact</h2>
            <p className="mt-1 text-xs text-muted">
              Receipt and order updates go to this email — not necessarily your
              sign-in email. Change it if you are ordering for someone else.
            </p>
            <label className="mt-4 block">
              <span className="field-label">Email for this order</span>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                  setHighlightMissing(null);
                }}
                className="input-field"
                placeholder="you@example.com"
                autoComplete="email"
                ref={emailInputRef}
              />
            </label>
          </section>

          <section
            ref={deliveryAddressRef}
            className={`border border-line bg-white p-5 md:p-6 ${
              highlightMissing === "address" ? "ring-2 ring-terracotta/30" : ""
            }`}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl">Delivery address</h2>
                <p className="mt-1 text-xs text-muted">Where we ship this order.</p>
              </div>
              {addresses.length > 0 && !showAddressForm ? (
                <button
                  type="button"
                  className="text-xs font-medium text-terracotta hover:underline"
                  onClick={() => {
                    addressFormIntentRef.current = true;
                    setShowAddressForm(true);
                  }}
                >
                  Add new
                </button>
              ) : null}
            </div>
            {addresses.length > 0 && !showAddressForm ? (
              <div className="space-y-3">
                {addresses.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAddressId(a.id)}
                    className={`w-full border p-4 text-left transition md:p-5 ${
                      addressId === a.id
                        ? "border-terracotta bg-terracotta/[0.03]"
                        : "border-line hover:border-ink/25"
                    }`}
                  >
                    <p className="font-medium">{a.fullName}</p>
                    <p className="mt-1 text-sm text-muted">
                      {a.addressLine1}
                      {a.addressLine2 ? `, ${a.addressLine2}` : ""}, {a.city}{" "}
                      {a.pincode}
                    </p>
                    <p className="mt-1 text-sm text-muted">{a.phone}</p>
                  </button>
                ))}
              </div>
            ) : null}
            {showAddressForm ? (
              <InlineAddressForm
                accountPhone={user.phone}
                makeDefault={addresses.length === 0}
                onSaved={(saved) => {
                  addressFormIntentRef.current = false;
                  setAddressId(saved.id);
                  setShowAddressForm(false);
                  setHighlightMissing(null);
                }}
                onCancel={
                  addresses.length > 0
                    ? () => {
                        addressFormIntentRef.current = false;
                        setShowAddressForm(false);
                        setHighlightMissing(null);
                      }
                    : undefined
                }
              />
            ) : null}
            {addresses.length > 0 ? (
              <p className="mt-4 text-[11px] text-muted">
                Manage all saved addresses in{" "}
                <Link
                  href="/account?tab=addresses"
                  className="text-terracotta underline-offset-2 hover:underline"
                >
                  your account
                </Link>
                .
              </p>
            ) : null}
          </section>
        </div>

        <BagOrderSummary
          mode="bag"
          title="Order summary"
          itemCount={itemCount}
          items={items}
          subtotal={subtotal}
          discount={discount}
          discountLabel={discountLabel}
          appliedCode={appliedCode}
          autoApplied={autoApplied}
          discountPaise={discountPaise}
          shipping={shippingEstimate}
          total={total}
          freeShipAt={freeShipMin}
          afterDiscount={afterDiscount}
          flatShipFee={listShipFee}
          deliveryPincode={address?.pincode ?? null}
          fulfillmentPlan={fulfillmentPlan}
          fulfillmentPlanLoading={planLoading}
          fulfillmentPlanError={planError}
          onRemoveUnavailable={(line) => {
            removeItem(line.productId, line.size);
            toast("Item removed from bag", "success");
          }}
          deliverySummary={
            address
              ? {
                  fullName: address.fullName,
                  city: address.city,
                  pincode: address.pincode,
                  phone: address.phone,
                }
              : null
          }
          orderEmail={orderEmail || null}
          returnWindowDays={returnWindowDays}
          paymentMethods={paymentMethods}
          couponInput={couponInput}
          onCouponInputChange={setCouponInput}
          onApplyCoupon={(code) => void applyCouponCode(code)}
          onRemoveCoupon={removeCoupon}
          couponError={couponError}
          showTrustStrip
          footer={
            <>
              {error === "stock" ? (
                <div className="mb-4 border border-terracotta/30 bg-terracotta/5 px-4 py-3">
                  <p className="text-sm text-ink">
                    Stock changed while you were checking out.
                  </p>
                  <button
                    type="button"
                    className="mt-2 text-[11px] uppercase tracking-[0.16em] text-terracotta underline-offset-2 hover:underline"
                    onClick={() => setError(null)}
                  >
                    Review items above
                  </button>
                </div>
              ) : error ? (
                <p className="mb-4 border border-terracotta/40 bg-terracotta/5 p-3 text-xs text-terracotta">
                  {error}
                </p>
              ) : null}
              <button
                type="button"
                disabled={
                  loading ||
                  planLoading ||
                  !emailReady ||
                  !address ||
                  Boolean(planError) ||
                  !fulfillmentPlan ||
                  !fulfillmentPlan.canCheckout
                }
                className="btn-primary w-full disabled:opacity-70"
                onClick={() => void placeOrder()}
              >
                <BusyContent busy={loading} tone="light">
                  {`Pay ${formatINR(total)} securely`}
                </BusyContent>
              </button>
              <p className="mt-3 text-center text-[11px] text-muted">
                Opens secure Razorpay checkout
              </p>
            </>
          }
        />
      </div>
      </div>

      {/* Sticky mobile pay */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-cream/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-widest text-muted">
              Payable
            </p>
            <p className="font-serif text-lg text-terracotta">
              {formatINR(total)}
            </p>
          </div>
          <button
            type="button"
            disabled={
              loading ||
              planLoading ||
              !emailReady ||
              !address ||
              Boolean(planError) ||
              !fulfillmentPlan ||
              !fulfillmentPlan.canCheckout
            }
            className="btn-primary !px-5 !py-3 disabled:opacity-70"
            onClick={() => void placeOrder()}
          >
            <BusyContent busy={loading} tone="light">
              Pay securely
            </BusyContent>
          </button>
        </div>
      </div>
      <div className="h-20 lg:hidden" aria-hidden />
    </main>
    </>
  );
}
