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
import AddressFormModal from "@/components/address-form-modal";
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
  const [addressModalOpen, setAddressModalOpen] = useState(false);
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
  const [checkoutPaused, setCheckoutPaused] = useState(false);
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
    void fetchBootstrap().then((b) => {
      if (!b) return;
      setFreeShipMin(b.freeShippingMinPaise / 100);
      setFlatShip(b.flatShippingPaise / 100);
      if (b.returnWindowDays) setReturnWindowDays(b.returnWindowDays);
      if (Array.isArray(b.paymentMethods) && b.paymentMethods.length) {
        setPaymentMethods(b.paymentMethods);
      }
      setCheckoutPaused(Boolean(b.checkoutPaused));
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
      <main className="container-site page-enter py-16 md:py-24">
        <div className="mx-auto max-w-md border border-ink/10 bg-white px-6 py-12 text-center md:px-10 md:py-14">
          <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
            Checkout
          </p>
          <h1 className="mt-3 font-serif text-3xl tracking-tight text-ink">
            Sign in to continue
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink/55">
            Your bag is saved — sign in to place your order.
          </p>
          <button
            type="button"
            className="cta-link mt-8"
            onClick={openLogin}
          >
            Sign in
          </button>
        </div>
      </main>
    );
  }

  const orderEmail = email.trim();
  const emailReady = isValidEmail(orderEmail);
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);

  function scrollToDelivery() {
    if (addresses.length === 0) {
      setAddressModalOpen(true);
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
      <main className="mx-auto max-w-[1100px] page-enter px-4 pb-8 pt-5 sm:px-6 sm:pb-12 sm:pt-8 md:pt-12">
      <div className="stagger-children">
      <CheckoutStepper current={1} />
      <h1 className="font-serif text-[2rem] leading-none tracking-tight text-ink sm:text-[2.35rem] md:text-[2.75rem]">
        Checkout
      </h1>
      <p className="mt-2 mb-8 max-w-md text-[13px] leading-relaxed text-ink/50 sm:mb-12 sm:text-[14px]">
        Review, confirm delivery, pay once.
      </p>
      {checkoutPaused ? (
        <div className="mb-8 text-[13px] text-ink/70">
          Checkout is temporarily paused. You can review your bag, but payment is
          unavailable until we reopen.
        </div>
      ) : null}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:gap-16 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:gap-20">
        <div className="space-y-10 sm:space-y-12">
          <section>
            <div className="mb-5 flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-xl text-ink sm:text-2xl">Items</h2>
              <p className="text-[11px] uppercase tracking-[0.14em] text-ink/40">
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </p>
            </div>
            <ul className="divide-y divide-ink/10">
              {items.map((item) => {
                const available =
                  item.product.stock?.[item.size] ?? Number.POSITIVE_INFINITY;
                const atMax =
                  Number.isFinite(available) && item.quantity >= available;
                return (
                  <li
                    key={`${item.productId}-${item.size}`}
                    className="flex gap-4 py-5 first:pt-0 last:pb-0 sm:gap-5 sm:py-6"
                  >
                    <Link
                      href={`/product/${item.productId}`}
                      className="relative aspect-[3/4] h-24 shrink-0 overflow-hidden bg-[#f0f0f0] sm:h-28"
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
                            className="font-serif text-[15px] leading-snug text-ink transition hover:opacity-70 sm:text-base"
                          >
                            {item.product.name}
                          </Link>
                          <p className="mt-1 text-[12px] text-ink/45">
                            {item.product.color} · Size {item.size}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="flex h-8 w-8 shrink-0 items-center justify-center text-ink/30 transition hover:text-ink"
                          aria-label="Remove"
                          onClick={() => {
                            removeItem(item.productId, item.size);
                            toast("Removed from bag");
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-3 text-sm">
                          <button
                            type="button"
                            className="text-ink disabled:opacity-30"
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
                          <span className="min-w-[1.25rem] text-center tabular-nums text-ink">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            className="text-ink disabled:opacity-30"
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
                        <p className="font-serif text-base tabular-nums text-ink">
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
            className={
              highlightMissing === "email" ? "ring-1 ring-ink/20 ring-offset-8" : ""
            }
          >
            <h2 className="font-serif text-xl text-ink sm:text-2xl">Contact</h2>
            <p className="mt-1.5 max-w-md text-[13px] text-ink/45">
              Receipt and updates for this order.
            </p>
            <label className="mt-5 block max-w-md">
              <span className="field-label">Email</span>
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
            className={
              highlightMissing === "address"
                ? "ring-1 ring-ink/20 ring-offset-8"
                : ""
            }
          >
            <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-serif text-xl text-ink sm:text-2xl">
                  Delivery
                </h2>
                <p className="mt-1.5 text-[13px] text-ink/45">
                  Where we ship this order.
                </p>
              </div>
              {addresses.length > 0 ? (
                <button
                  type="button"
                  className="nav-link self-start shrink-0 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/50"
                  onClick={() => setAddressModalOpen(true)}
                >
                  + New address
                </button>
              ) : null}
            </div>
            {addresses.length > 0 ? (
              <div className="space-y-1">
                {addresses.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAddressId(a.id)}
                    className={`w-full border-b border-ink/10 py-4 text-left transition last:border-b-0 ${
                      addressId === a.id ? "opacity-100" : "opacity-55 hover:opacity-90"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          addressId === a.id ? "bg-ink" : "bg-ink/20"
                        }`}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-ink">
                          {a.fullName}
                        </p>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink/55">
                          {a.addressLine1}
                          {a.addressLine2 ? `, ${a.addressLine2}` : ""}, {a.city}{" "}
                          {a.pincode}
                        </p>
                        <p className="mt-0.5 text-[12px] text-ink/40">{a.phone}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center">
                <p className="text-sm text-ink/50">No saved address yet.</p>
                <button
                  type="button"
                  className="cta-link mt-5 w-full sm:w-auto"
                  onClick={() => setAddressModalOpen(true)}
                >
                  Add address
                </button>
              </div>
            )}
            {addresses.length > 0 ? (
              <p className="mt-4 text-[11px] text-ink/35">
                Manage in{" "}
                <Link href="/account?tab=profile" className="nav-link text-ink">
                  your account
                </Link>
                .
              </p>
            ) : null}
            <AddressFormModal
              open={addressModalOpen}
              onClose={() => setAddressModalOpen(false)}
              accountPhone={user.phone}
              makeDefault={addresses.length === 0}
              onSaved={(saved) => {
                setAddressId(saved.id);
                setHighlightMissing(null);
              }}
            />
          </section>
        </div>

        <BagOrderSummary
          mode="bag"
          title="Total"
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
            <div className="hidden lg:block">
              {error === "stock" ? (
                <div className="mb-4 text-[13px] text-ink">
                  <p>Stock changed while you were checking out.</p>
                  <button
                    type="button"
                    className="mt-2 text-[11px] uppercase tracking-[0.16em] text-ink/50 underline-offset-2 hover:text-ink hover:underline"
                    onClick={() => setError(null)}
                  >
                    Review items above
                  </button>
                </div>
              ) : error ? (
                <p className="mb-4 text-[12px] text-ink/70">{error}</p>
              ) : null}
              <button
                type="button"
                disabled={
                  loading ||
                  checkoutPaused ||
                  planLoading ||
                  !emailReady ||
                  !address ||
                  Boolean(planError) ||
                  !fulfillmentPlan ||
                  !fulfillmentPlan.canCheckout
                }
                className="cta-link cta-link-block w-full disabled:opacity-70"
                onClick={() => void placeOrder()}
              >
                <BusyContent busy={loading} tone="light">
                  {`Pay ${formatINR(total)}`}
                </BusyContent>
              </button>
              <p className="mt-3 text-center text-[11px] text-ink/35">
                Secure Razorpay checkout
              </p>
            </div>
          }
        />
      </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-paper/95 px-4 py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        {error && error !== "stock" ? (
          <p className="mb-2 line-clamp-2 text-[11px] text-ink/65">{error}</p>
        ) : null}
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
              Total
            </p>
            <p className="font-serif text-xl tabular-nums text-ink">
              {formatINR(total)}
            </p>
          </div>
          <button
            type="button"
            disabled={
              loading ||
              checkoutPaused ||
              planLoading ||
              !emailReady ||
              !address ||
              Boolean(planError) ||
              !fulfillmentPlan ||
              !fulfillmentPlan.canCheckout
            }
            className="btn-primary min-w-[9rem] !px-5 !py-3.5 disabled:opacity-70"
            onClick={() => void placeOrder()}
          >
            <BusyContent busy={loading} tone="light">
              Pay
            </BusyContent>
          </button>
        </div>
      </div>
      <div className="h-24 lg:hidden" aria-hidden />
    </main>
    </>
  );
}
