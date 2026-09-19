"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CheckoutStepper from "@/components/checkout-stepper";
import { useFormatPrice } from "@/lib/use-format-price";
import {
  cancelRazorpayPayment,
  createCheckoutSession,
  fetchFulfillmentPlan,
  friendlyFulfillmentError,
  isTransientCheckoutError,
  loadRazorpayScript,
  type FulfillmentPlan,
  type FulfillmentPlanUnavailable,
} from "@/lib/checkout-api";
import {
  fetchBootstrap,
  quotePromotion,
  type PromoNearMiss,
} from "@/lib/customer-api";
import { fetchShippingQuote } from "@/lib/shipping-quote";
import { savePendingPayment } from "@/lib/last-order";
import { useCartStore } from "@/store/cart";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";
import PaymentHandoff from "@/components/payment-handoff";
import { BusyContent, ROUTE_PROGRESS_BAR_ONLY_ATTR } from "@/components/loader";
import { useCatalogProducts } from "@/lib/use-catalog";
import AddressFormModal from "@/components/address-form-modal";
import BagOrderSummary from "@/components/bag-order-summary";
import CheckoutOfferCard, {
  offerScopeLabel,
  type OfferAppliesTo,
} from "@/components/checkout-offer-card";
import { CheckoutPageSkeleton } from "@/components/skeletons";
import AuthGate from "@/components/auth-gate";
import { pinWindowScroll } from "@/lib/sticky-chrome-lock";
import {
  addressFormError,
  isValidEmail,
  isValidIndianPincode,
  isValidPostalCode,
} from "@/lib/validation";
import {
  isIndiaMarket,
  isMarketsEnabled,
  marketAllowsCountry,
  marketPrimaryCountry,
  findMarketForCountry,
} from "@/lib/markets";
import { countryName } from "@/lib/phone-countries";
import { useMarketStore } from "@/store/market";
import { lineStockHint } from "@/lib/bag-stock-hints";
import { bagStockDetailMessage, notifyBagStockSync } from "@/lib/bag-stock-notify";
import { revalidateBagStock } from "@/lib/revalidate-bag-stock";
import { productAvailableFor } from "@/lib/product-stock";
import {
  adjustmentFromBagSync,
  applyPlanStockLines,
  hasStockAdjustment,
  isStockUnavailableCode,
  mergeStockAdjustments,
  type StockAdjustment,
} from "@/lib/apply-plan-stock";
import Link from "next/link";

const HANDOFF_MS = 280;
const RZP_THEME = "#0A0A0A";

type PayStage = "checking" | "creating" | "opening" | "waiting";

function payStageLabel(stage: PayStage | null): string | null {
  switch (stage) {
    case "checking":
      return "Checking bag…";
    case "creating":
      return "Creating order…";
    case "opening":
      return "Opening checkout…";
    case "waiting":
      return "Complete payment in the window";
    default:
      return null;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function razorpayBrandImage() {
  if (typeof window === "undefined") return undefined;
  const origin = window.location.origin;
  if (!origin.startsWith("https://")) return undefined;
  return `${origin}/brand/logo-ink.png`;
}

function stockBlockReason(
  lines: FulfillmentPlanUnavailable[],
  fallback?: string | null,
): string {
  const stock = lines.filter((l) => isStockUnavailableCode(l.code));
  if (!stock.length) {
    return (
      fallback ||
      lines[0]?.message ||
      "We can’t deliver to this address."
    );
  }
  if (stock.length === 1) {
    const l = stock[0];
    if (l.code === "OOS") {
      return `${l.productName} (size ${l.size}) sold out and was removed.`;
    }
    return `${l.productName} (size ${l.size}): only ${l.available ?? "limited"} left — quantity updated.`;
  }
  return `${stock.length} items were sold out or low on stock — your bag was updated.`;
}

function stockMessageFromApi(err: unknown): string | null {
  if (err && typeof err === "object") {
    const e = err as {
      code?: string;
      available?: number;
      need?: number;
      message?: string;
      sku?: string;
      unavailable?: FulfillmentPlanUnavailable[];
    };
    if (Array.isArray(e.unavailable) && e.unavailable.length) {
      return stockBlockReason(e.unavailable, e.message);
    }
    if (e.code === "INSUFFICIENT_STOCK") {
      const available = Number(e.available ?? 0);
      const need = Number(e.need ?? 0);
      const sku = e.sku ? ` (${e.sku})` : "";
      if (available <= 0) {
        return `An item${sku} just sold out. Remove it or pick another size.`;
      }
      if (need > 0) {
        return `Only ${available} left${sku} — your bag has ${need}. Update the quantity, then try again.`;
      }
      return `Not enough stock${sku}. Lower the quantity and try again.`;
    }
    if (e.code === "FULFILLMENT_UNAVAILABLE" || e.code === "PLAN_STALE") {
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

function planItemsKey(
  lines: { productId: string; size: string; quantity: number }[],
) {
  return lines
    .map((i) => `${i.productId}:${i.size}:${i.quantity}`)
    .sort()
    .join("|");
}

export default function CheckoutPage() {
  const router = useRouter();
  const formatPrice = useFormatPrice();
  const market = useMarketStore((s) => s.market);
  const markets = useMarketStore((s) => s.markets);
  const setMarket = useMarketStore((s) => s.setMarket);
  const marketReady = useMarketStore((s) => s.ready);
  const marketPrimary = isMarketsEnabled()
    ? marketPrimaryCountry(market)
    : "IN";
  const indiaDelivery = isMarketsEnabled() ? isIndiaMarket(market) : true;
  const items = useCartStore((s) => s.items);
  const getTotal = useCartStore((s) => s.getTotal);
  const clearCart = useCartStore((s) => s.clearCart);
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const syncStockFromProducts = useCartStore((s) => s.syncStockFromProducts);
  const cartReady = useCartStore((s) => s._hasHydrated);
  const { products: catalog, loading: catalogLoading } = useCatalogProducts();
  const { ready, user, isLoggedIn, refresh } = useAuthStore();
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
  const [planRetry, setPlanRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [payStage, setPayStage] = useState<PayStage | null>(null);
  const paymentInFlightRef = useRef(false);
  const planFetchPausedRef = useRef(false);
  const hasFulfillmentPlanRef = useRef(false);
  const stockSynced = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [stockDetail, setStockDetail] = useState<string | null>(null);
  const [stockAdjustments, setStockAdjustments] =
    useState<StockAdjustment | null>(null);
  const [shopBusy, setShopBusy] = useState(false);
  const appliedPlanStockKey = useRef("");
  const [discountPaise, setDiscountPaise] = useState(0);
  const [discountLabel, setDiscountLabel] = useState<string | null>(null);
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [autoApplied, setAutoApplied] = useState(false);
  const [offerAppliesTo, setOfferAppliesTo] = useState<OfferAppliesTo | null>(
    null,
  );
  const [offerPercent, setOfferPercent] = useState<number | null>(null);
  const [qualifyingProductIds, setQualifyingProductIds] = useState<string[]>(
    [],
  );
  const [nearMiss, setNearMiss] = useState<PromoNearMiss | null>(null);
  const [handoffOrder, setHandoffOrder] = useState<string | null>(null);
  const [returnWindowDays, setReturnWindowDays] = useState(1);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [checkoutPaused, setCheckoutPaused] = useState(false);
  const [highlightMissing, setHighlightMissing] = useState<
    null | "email" | "address"
  >(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const deliveryAddressRef = useRef<HTMLElement | null>(null);

  // Live product ATP on entry + tab focus (not the 60s catalog list cache).
  useEffect(() => {
    if (!cartReady || paymentInFlightRef.current) return;
    if (!items.length) return;

    let cancelled = false;
    async function run(force: boolean) {
      const result = await revalidateBagStock({ force });
      if (cancelled || result.skipped) return;
      const adj = adjustmentFromBagSync(result);
      if (adj) {
        setStockAdjustments((prev) => mergeStockAdjustments(prev, adj));
        const msg =
          bagStockDetailMessage(result) ||
          (result.removed
            ? "Some items sold out and were removed from your bag"
            : "Quantities updated to match available stock");
        setStockDetail(msg);
        setError("stock");
      }
      stockSynced.current = true;
    }

    void run(true);

    function onVisibility() {
      if (document.visibilityState === "visible") void run(false);
    }
    function onFocus() {
      void run(false);
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [cartReady, items.length]);

  // Fallback: if live revalidate skipped (mock catalog), still sync once from list.
  useEffect(() => {
    if (!cartReady || catalogLoading || stockSynced.current) return;
    if (!catalog.length && items.length) return;
    const result = syncStockFromProducts(catalog);
    stockSynced.current = true;
    const adj = adjustmentFromBagSync(result);
    if (adj) {
      setStockAdjustments((prev) => mergeStockAdjustments(prev, adj));
      const msg =
        bagStockDetailMessage(result) ||
        (result.removed
          ? "Some items sold out and were removed from your bag"
          : "Quantities updated to match available stock");
      setStockDetail(msg);
      setError("stock");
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
    if (items.length === 0 && !hasStockAdjustment(stockAdjustments)) {
      router.replace("/cart");
    }
  }, [cartReady, items.length, router, stockAdjustments]);

  useEffect(() => {
    if (!ready) return;
    if (!isLoggedIn()) return;
    void refresh().catch(() => {});
  }, [ready, isLoggedIn, refresh]);

  useEffect(() => {
    void loadRazorpayScript();
  }, []);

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
  const discount = discountPaise / 100;
  const afterDiscount = Math.max(0, subtotal - discount);
  const afterDiscountPaise = Math.round(afterDiscount * 100);
  const addresses = user?.addresses || [];
  const eligibleAddresses = useMemo(() => {
    if (!isMarketsEnabled()) return addresses;
    return addresses.filter((a) =>
      marketAllowsCountry(market, a.countryCode || "IN"),
    );
  }, [addresses, market]);
  const ineligibleAddresses = useMemo(() => {
    if (!isMarketsEnabled()) return [];
    return addresses.filter(
      (a) => !marketAllowsCountry(market, a.countryCode || "IN"),
    );
  }, [addresses, market]);
  const address =
    eligibleAddresses.find((a) => a.id === addressId) ||
    (!addressId ? eligibleAddresses[0] : undefined);
  const addressCountryMismatch =
    isMarketsEnabled() &&
    address &&
    !marketAllowsCountry(market, address.countryCode || "IN");

  useEffect(() => {
    if (!ready || !isMarketsEnabled() || !marketReady) return;
    if (addressId && eligibleAddresses.some((a) => a.id === addressId)) return;
    const next = eligibleAddresses[0]?.id ?? null;
    setAddressId(next);
  }, [ready, marketReady, addressId, eligibleAddresses, market?.handle]);

  const deliveryCountry = (() => {
    if (!isMarketsEnabled()) return "IN";
    if (address && marketAllowsCountry(market, address.countryCode || "IN")) {
      return (address.countryCode || marketPrimary).toUpperCase();
    }
    return marketPrimary;
  })();
  const shippingEstimate =
    quotedShip != null
      ? quotedShip / 100
      : indiaDelivery
        ? afterDiscount >= freeShipMin
          ? 0
          : flatShip
        : 0;
  const listShipFee =
    quotedListShip != null
      ? quotedListShip / 100
      : indiaDelivery
        ? flatShip
        : 0;
  const total = afterDiscount + shippingEstimate;
  const payLabel = payStageLabel(payStage);

  const itemsPlanKey = useMemo(
    () =>
      planItemsKey(
        items.map((i) => ({
          productId: i.productId,
          size: i.size,
          quantity: i.quantity,
        })),
      ),
    [items],
  );

  /** Refetch packs only when address or cart lines (stock) change — not promos/discounts. */
  const planFetchKey = useMemo(
    () =>
      [
        addressId ?? "",
        address?.pincode?.trim() ?? "",
        deliveryCountry,
        market?.handle ?? "",
        itemsPlanKey,
      ].join("::"),
    [
      addressId,
      address?.pincode,
      deliveryCountry,
      market?.handle,
      itemsPlanKey,
    ],
  );

  // Fulfillment plan for selected address (India: Delhivery; intl: market shipping profiles)
  useEffect(() => {
    let cancelled = false;
    if (planFetchPausedRef.current || paymentInFlightRef.current) return;
    if (!ready) return;

    const postal = address?.pincode?.trim() ?? "";
    const pinValid = indiaDelivery
      ? /^[1-9]\d{5}$/.test(postal.replace(/\D/g, ""))
      : isValidPostalCode(deliveryCountry, postal);
    if (!postal || !pinValid || items.length === 0 || !marketReady) {
      hasFulfillmentPlanRef.current = false;
      setFulfillmentPlan(null);
      setPlanError(null);
      setPlanLoading(false);
      setQuotedListShip(null);
      setQuotedShip(null);
      return;
    }

    const showSkeleton = !hasFulfillmentPlanRef.current;
    if (showSkeleton) setPlanLoading(true);

    void (async () => {
      const body = {
        items: items.map((i) => ({
          productId: i.productId,
          size: i.size,
          quantity: i.quantity,
        })),
        pincode: postal,
        countryCode: deliveryCountry,
        market: market?.handle,
      };
      const attempts = 3;
      for (let i = 0; i < attempts; i++) {
        try {
          const plan = await fetchFulfillmentPlan(body);
          if (cancelled || planFetchPausedRef.current) return;
          const stockKey = (plan.unavailable ?? [])
            .filter((l) => isStockUnavailableCode(l.code))
            .map((l) => `${l.productId}:${l.size}:${l.code}:${l.available ?? ""}`)
            .join("|");
          if (stockKey && stockKey !== appliedPlanStockKey.current) {
            appliedPlanStockKey.current = stockKey;
            const adj = applyPlanStockLines(plan.unavailable ?? []);
            if (adj) {
              setStockAdjustments((prev) => mergeStockAdjustments(prev, adj));
              setStockDetail(
                adj.removed.length
                  ? adj.removed.length === 1
                    ? `${adj.removed[0].name} (size ${adj.removed[0].size}) sold out — removed from this order`
                    : `${adj.removed.length} items sold out — removed from this order`
                  : adj.clamped.length === 1
                    ? `${adj.clamped[0].name} (size ${adj.clamped[0].size}): only ${adj.clamped[0].available} left — quantity updated`
                    : "Quantities updated to match available stock",
              );
              setError("stock");
            }
          }
          hasFulfillmentPlanRef.current = true;
          setFulfillmentPlan(plan);
          setPlanError(null);
          setQuotedListShip(plan.shippingListPaise);
          setQuotedShip(plan.shippingPaise);
          if (!cancelled && !planFetchPausedRef.current) setPlanLoading(false);
          return;
        } catch (e) {
          if (cancelled || planFetchPausedRef.current) return;
          const retry = isTransientCheckoutError(e) && i < attempts - 1;
          if (retry) {
            await new Promise((r) => setTimeout(r, 350 * (i + 1)));
            if (cancelled || planFetchPausedRef.current) return;
            continue;
          }
          hasFulfillmentPlanRef.current = false;
          setFulfillmentPlan(null);
          setPlanError(friendlyFulfillmentError(e));
          if (indiaDelivery) {
            try {
              const pin = postal.replace(/\D/g, "").slice(0, 6);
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
          }
          if (!cancelled && !planFetchPausedRef.current) setPlanLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- appliedCode read at fetch time; discount shipping handled separately
  }, [planFetchKey, items.length, indiaDelivery, marketReady, ready, planRetry]);

  // Delivery fee when promo/discount changes — no pack re-fetch.
  useEffect(() => {
    if (!indiaDelivery || !fulfillmentPlan || planFetchPausedRef.current) return;
    const postal = address?.pincode?.trim() ?? "";
    const pin = postal.replace(/\D/g, "").slice(0, 6);
    if (!/^[1-9]\d{5}$/.test(pin)) return;

    let cancelled = false;
    void fetchShippingQuote({ toPin: pin, afterDiscountPaise }).then((q) => {
      if (cancelled || !q?.quoted) return;
      setQuotedListShip(q.listPaise ?? null);
      setQuotedShip(q.chargedPaise ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [
    afterDiscountPaise,
    address?.pincode,
    indiaDelivery,
    fulfillmentPlan?.destPin,
  ]);

  const promoItems = useMemo(
    () =>
      items.map((i) => ({
        productId: i.productId,
        size: i.size,
        quantity: i.quantity,
      })),
    [items],
  );

  // Best auto-apply offer for this cart — server prices + stock
  useEffect(() => {
    let cancelled = false;
    if (promoItems.length === 0) {
      setDiscountPaise(0);
      setDiscountLabel(null);
      setAppliedCode(null);
      setAutoApplied(false);
      setOfferAppliesTo(null);
      setOfferPercent(null);
      setQualifyingProductIds([]);
      setNearMiss(null);
      return;
    }
    void (async () => {
      try {
        const q = await quotePromotion(promoItems, market?.handle);
        if (cancelled) return;
        setDiscountPaise(q.discountPaise);
        setDiscountLabel(q.label);
        setAppliedCode(null);
        setAutoApplied(Boolean(q.autoApplied && q.discountPaise > 0));
        setOfferAppliesTo(q.appliesTo);
        setOfferPercent(q.value);
        setQualifyingProductIds(q.qualifyingProductIds);
        setNearMiss(q.discountPaise > 0 ? null : q.nearMiss);
      } catch {
        if (cancelled) return;
        setDiscountPaise(0);
        setDiscountLabel(null);
        setAppliedCode(null);
        setAutoApplied(false);
        setOfferAppliesTo(null);
        setOfferPercent(null);
        setQualifyingProductIds([]);
        setNearMiss(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [promoItems, market?.handle, user?.id]);

  if (handoffOrder) {
    return (
      <main>
        <PaymentHandoff orderNumber={handoffOrder} />
      </main>
    );
  }

  if (!cartReady) {
    return <CheckoutPageSkeleton />;
  }

  if (items.length === 0 && !hasStockAdjustment(stockAdjustments)) {
    // After payment we clear the bag before navigating — keep the handoff,
    // never flash an empty bag mid-checkout.
    if (paymentInFlightRef.current) {
      return (
        <main>
          <PaymentHandoff />
        </main>
      );
    }
    return <CheckoutPageSkeleton />;
  }

  if (!ready || !user) {
    return (
      <main>
        <AuthGate
          title="Sign in to continue"
          description="Your bag is saved — sign in to place your order."
        />
      </main>
    );
  }

  const orderEmail = email.trim();
  const emailReady = isValidEmail(orderEmail);
  const itemCount = items.reduce((n, i) => n + i.quantity, 0);
  const qualifyingIdSet = new Set(qualifyingProductIds);
  const lineOnOffer = (productId: string) => {
    if (discountPaise <= 0) return false;
    if (offerAppliesTo === "ALL" || offerAppliesTo === "CUSTOMERS") return true;
    return qualifyingIdSet.has(productId);
  };
  const bagLineCount = items.length;
  const qualifyingLineCount = items.filter((i) =>
    lineOnOffer(i.productId),
  ).length;
  const offerScope =
    discountPaise > 0
      ? offerScopeLabel(offerAppliesTo, qualifyingLineCount, bagLineCount)
      : null;

  const addressPostal = address?.pincode?.trim() ?? "";
  const addressPostalValid = address
    ? indiaDelivery
      ? isValidIndianPincode(addressPostal)
      : isValidPostalCode(deliveryCountry, addressPostal)
    : false;

  const payDisabled =
    loading ||
    checkoutPaused ||
    !marketReady ||
    (planLoading && !fulfillmentPlan) ||
    !emailReady ||
    !address ||
    Boolean(planError) ||
    items.length === 0 ||
    !fulfillmentPlan ||
    !fulfillmentPlan.canCheckout;

  let payBlockReason: string | null = null;
  if (!loading) {
    if (checkoutPaused) {
      payBlockReason = "Checkout is temporarily unavailable.";
    } else if (!marketReady) {
      payBlockReason = "Loading your market…";
    } else if (!emailReady) {
      payBlockReason = "Enter a valid email to continue.";
    } else if (!address) {
      payBlockReason =
        eligibleAddresses.length === 0 && ineligibleAddresses.length > 0
          ? `Saved addresses are outside ${market?.name ?? "this market"}. Add a ${market?.name ?? "local"} address or change Ship to.`
          : "Add a delivery address to continue.";
    } else if (addressCountryMismatch) {
      payBlockReason = `This address is outside ${market?.name ?? "your market"}. Change Ship to or pick another address.`;
    } else if (!addressPostalValid) {
      payBlockReason = indiaDelivery
        ? "Enter a valid 6-digit PIN for delivery."
        : "Enter a valid postal code for delivery.";
    } else if (planLoading && !fulfillmentPlan) {
      payBlockReason = "Checking delivery to your address…";
    } else if (planError) {
      payBlockReason = planError;
    } else if (items.length === 0) {
      payBlockReason = "Everything in this bag sold out.";
    } else if (fulfillmentPlan && !fulfillmentPlan.canCheckout) {
      payBlockReason = stockBlockReason(
        fulfillmentPlan.unavailable ?? [],
        fulfillmentPlan.message,
      );
    } else if (!fulfillmentPlan) {
      payBlockReason = "We can’t deliver to this address.";
    }
  }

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
    if (loading || paymentInFlightRef.current) return;
    if (!items.length) {
      setError("Your bag is empty");
      return;
    }
    if (!address || addressCountryMismatch) {
      setHighlightMissing("address");
      setError(
        addressCountryMismatch
          ? `Delivery must match Ship to (${market?.name ?? "market"}).`
          : "Add a delivery address below to continue",
      );
      scrollToDelivery();
      return;
    }
    if (!marketAllowsCountry(market, deliveryCountry)) {
      setError("Delivery country does not match Ship to — change market or address.");
      return;
    }
    const addressErr = addressFormError({
      fullName: address.fullName,
      phone: address.phone,
      addressLine1: address.addressLine1,
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      countryCode: deliveryCountry,
    });
    if (addressErr) {
      setHighlightMissing("address");
      setError(addressErr);
      scrollToDelivery();
      return;
    }
    if (
      indiaDelivery
        ? !isValidIndianPincode(address.pincode)
        : !isValidPostalCode(deliveryCountry, address.pincode)
    ) {
      setHighlightMissing("address");
      setError(
        indiaDelivery
          ? "Enter a valid 6-digit PIN code"
          : "Enter a valid postal code",
      );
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

    setHighlightMissing(null);
    setLoading(true);
    setPayStage("checking");
    setError(null);
    setStockDetail(null);
    planFetchPausedRef.current = true;

    try {
      try {
        const result = await revalidateBagStock({ force: true });
        notifyBagStockSync(result);
      } catch {
        /* server still enforces ATP */
      }
      if (useCartStore.getState().items.length === 0) {
        setError("Your bag is empty");
        return;
      }

      const postal = address.pincode.trim();
      let freshPlan = await fetchFulfillmentPlan({
        items: useCartStore.getState().items.map((item) => ({
          productId: item.productId,
          size: item.size,
          quantity: item.quantity,
        })),
        pincode: postal,
        countryCode: deliveryCountry,
        market: isMarketsEnabled() ? market?.handle : undefined,
      });

      if (!freshPlan.canCheckout) {
        const stockIssue = (freshPlan.unavailable ?? []).some((l) =>
          isStockUnavailableCode(l.code),
        );
        if (stockIssue) {
          const adj = applyPlanStockLines(freshPlan.unavailable ?? []);
          if (adj) {
            setStockAdjustments((prev) => mergeStockAdjustments(prev, adj));
            notifyBagStockSync({
              skipped: false,
              removed: adj.removed.length > 0,
              clamped: adj.clamped.length > 0,
              priceChanged: false,
              removedItems: adj.removed,
              clampedItems: adj.clamped,
            });
          }
          const remaining = useCartStore.getState().items;
          if (!remaining.length) {
            setStockDetail("Everything in this bag sold out.");
            setError("stock");
            return;
          }
          const retryPlan = await fetchFulfillmentPlan({
            items: remaining.map((item) => ({
              productId: item.productId,
              size: item.size,
              quantity: item.quantity,
            })),
            pincode: postal,
            countryCode: deliveryCountry,
            market: isMarketsEnabled() ? market?.handle : undefined,
          });
          if (retryPlan.canCheckout) {
            hasFulfillmentPlanRef.current = true;
            setFulfillmentPlan(retryPlan);
            setPlanError(null);
            setQuotedListShip(retryPlan.shippingListPaise);
            setQuotedShip(retryPlan.shippingPaise);
            freshPlan = retryPlan;
          } else {
            const msg = stockBlockReason(
              retryPlan.unavailable ?? [],
              retryPlan.message,
            );
            setFulfillmentPlan(retryPlan);
            toast(msg, "error");
            setError(msg);
            return;
          }
        } else {
          const msg = stockBlockReason(
            freshPlan.unavailable ?? [],
            freshPlan.message,
          );
          setFulfillmentPlan((prev) =>
            prev
              ? {
                  ...prev,
                  canCheckout: false,
                  unavailable: freshPlan.unavailable,
                  message: freshPlan.message,
                }
              : freshPlan,
          );
          toast(msg, "error");
          setError(msg);
          return;
        }
      }

      hasFulfillmentPlanRef.current = true;
      setFulfillmentPlan(freshPlan);
      setPlanError(null);
      setQuotedListShip(freshPlan.shippingListPaise);
      setQuotedShip(freshPlan.shippingPaise);

      paymentInFlightRef.current = true;
      setPayStage("creating");
      const session = await createCheckoutSession({
        items: useCartStore.getState().items.map((item) => ({
          productId: item.productId,
          size: item.size,
          quantity: item.quantity,
        })),
        email: orderEmail,
        phone: address.phone,
        market: isMarketsEnabled() ? market?.handle : undefined,
        currencyCode: isMarketsEnabled() ? market?.currencyCode : undefined,
        shipping: {
          name: address.fullName,
          line1: address.addressLine1,
          line2: address.addressLine2 || undefined,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
          countryCode: deliveryCountry,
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

      setPayStage("opening");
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
        const unpin = pinWindowScroll();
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
          image: razorpayBrandImage(),
          order_id: rz.orderId,
          prefill: {
            name: address.fullName,
            email: orderEmail,
            contact: address.phone,
          },
          notes: { orderNumber },
          theme: { color: RZP_THEME },
          readonly: { email: true, contact: true },
          remember_customer: true,
          modal: {
            confirm_close: true,
            animation: true,
            ondismiss: () => {
              unpin();
              if (settled) return;
              void releaseHold("Payment cancelled — your bag is unchanged").then(
                () => {
                  settled = true;
                  reject(new Error("Payment cancelled"));
                },
              );
            },
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              unpin();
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
        });
        rzp.on("payment.failed", (response: unknown) => {
          unpin();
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
        try {
          rzp.open();
          setPayStage("waiting");
        } catch (openErr) {
          unpin();
          throw openErr;
        }
      });
    } catch (e) {
      paymentInFlightRef.current = false;
      const raw = (e as Error).message || "Checkout failed";
      if (raw === "Payment cancelled") return;

      const apiErr = e as {
        code?: string;
        unavailable?: FulfillmentPlanUnavailable[];
      };
      if (Array.isArray(apiErr.unavailable) && apiErr.unavailable.length) {
        const stockIssue = apiErr.unavailable.some((l) =>
          isStockUnavailableCode(l.code),
        );
        if (stockIssue) {
          const adj = applyPlanStockLines(apiErr.unavailable);
          if (adj) {
            setStockAdjustments((prev) => mergeStockAdjustments(prev, adj));
          }
        }
        const msg = stockBlockReason(apiErr.unavailable, raw);
        setFulfillmentPlan((prev) =>
          prev
            ? {
                ...prev,
                canCheckout: false,
                unavailable: apiErr.unavailable!,
                message: msg,
              }
            : prev,
        );
        toast(msg, "error");
        if (stockIssue) {
          setStockDetail(msg);
          setError("stock");
        } else {
          setError(msg);
        }
        return;
      }

      const stockMsg = stockMessageFromApi(e);
      if (stockMsg) {
        toast(stockMsg, "error");
        setStockDetail(stockMsg);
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
      setPayStage(null);
      planFetchPausedRef.current = false;
    }
  }

  return (
    <>
      <main className="mx-auto max-w-[1280px] overflow-x-clip inward-enter-top skeleton-swap-in px-4 pb-8 pt-5 sm:px-6 sm:pb-12 sm:pt-8 md:pt-12">
      <div className="stagger-children">
      <CheckoutStepper current={1} scrollOnMount={false} />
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
      {isMarketsEnabled() && marketReady && !indiaDelivery && market?.tax?.dutiesAtDelivery ? (
        <div className="mb-8 sf-card bg-paper-muted/30 px-4 py-3 text-[13px] leading-relaxed text-ink/70">
          Prices include product total in {market.currencyCode}. Import duties and
          taxes may apply on delivery in your country.
        </div>
      ) : null}
      <div className="grid w-full min-w-0 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,36rem)] lg:items-start lg:gap-12 xl:gap-16">
        <div className="space-y-10 sm:space-y-12">
          <section>
            <div className="mb-5 flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-xl text-ink sm:text-2xl">Items</h2>
              <p className="text-[11px] uppercase tracking-[0.14em] text-ink/40">
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </p>
            </div>
            {hasStockAdjustment(stockAdjustments) ? (
              <div className="mb-5 border border-ink/20 bg-ink/[0.03] px-4 py-3">
                <p className="text-xs font-semibold text-ink">
                  {items.length === 0
                    ? "Everything in this bag sold out."
                    : "This order was updated"}
                </p>
                {stockAdjustments?.removed.length ? (
                  <ul className="mt-2 space-y-1">
                    {stockAdjustments.removed.map((item) => (
                      <li
                        key={`rm-${item.name}-${item.size}`}
                        className="text-[12px] text-ink/55 line-through"
                      >
                        Removed · {item.name} (size {item.size}) — sold out
                      </li>
                    ))}
                  </ul>
                ) : null}
                {stockAdjustments?.clamped.length ? (
                  <ul className="mt-2 space-y-1">
                    {stockAdjustments.clamped.map((item) => (
                      <li
                        key={`cl-${item.name}-${item.size}`}
                        className="text-[12px] text-ink/70"
                      >
                        Quantity updated · {item.name} (size {item.size}) — only{" "}
                        {item.available} left
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
            {items.length === 0 && hasStockAdjustment(stockAdjustments) ? (
              <div className="py-6">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={shopBusy}
                  onClick={() => {
                    setShopBusy(true);
                    router.push("/shop");
                  }}
                >
                  <BusyContent busy={shopBusy}>Start shopping</BusyContent>
                </button>
              </div>
            ) : null}
            <ul className="divide-y divide-ink/10">
              {items.map((item) => {
                const available = productAvailableFor(item.product, item.size);
                const atMax =
                  Number.isFinite(available) && item.quantity >= available;
                const hint = lineStockHint(available, item.quantity);
                const planHit = fulfillmentPlan?.unavailable?.find(
                  (u) =>
                    u.productId === item.productId &&
                    u.size === item.size &&
                    isStockUnavailableCode(u.code),
                );
                const stockNote = planHit
                  ? planHit.code === "OOS"
                    ? `${item.product.name} (size ${item.size}) sold out — removed from this order`
                    : planHit.message
                  : hint;
                const oosLine = available <= 0;
                return (
                  <li
                    key={`${item.productId}-${item.size}`}
                    className="flex gap-4 py-5 first:pt-0 last:pb-0 sm:gap-5 sm:py-6"
                  >
                    <Link
                      href={`/product/${item.productId}`}
                      {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                      className="relative aspect-[3/4] h-24 shrink-0 overflow-hidden sm:h-28"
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
                            {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                            className="font-serif text-[15px] leading-snug text-ink transition hover:opacity-70 sm:text-base"
                          >
                            {item.product.name}
                          </Link>
                          <p className="mt-1 text-[12px] text-ink/45">
                            {item.product.color} · Size {item.size}
                          </p>
                          {lineOnOffer(item.productId) ? (
                            <p className="mt-1.5 text-[11px] uppercase tracking-[0.12em] text-ink/50">
                              On offer
                              {offerPercent ? ` · ${offerPercent}%` : ""}
                            </p>
                          ) : null}
                          {stockNote ? (
                            <p
                              className={`mt-1.5 text-[12px] ${oosLine || planHit ? "font-medium text-ink" : "text-ink/70"}`}
                            >
                              {stockNote}
                            </p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="flex h-12 w-12 shrink-0 items-center justify-center text-ink/30 transition hover:text-ink"
                          aria-label={`Remove ${item.product.name}`}
                          onClick={() => {
                            removeItem(item.productId, item.size);
                            toast("Removed from bag");
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1 text-sm">
                          <button
                            type="button"
                            className="flex h-12 w-12 items-center justify-center text-ink disabled:opacity-30"
                            aria-label="Decrease quantity"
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
                            className="flex h-12 w-12 items-center justify-center text-ink disabled:opacity-30"
                            aria-label="Increase quantity"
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
                          {formatPrice(
                            item.product.price * item.quantity,
                            item.product.currencyCode,
                          )}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <CheckoutOfferCard
            discountPaise={discountPaise}
            label={discountLabel}
            percent={offerPercent}
            appliesTo={offerAppliesTo}
            qualifyingCount={qualifyingLineCount}
            itemCount={bagLineCount}
            nearMiss={nearMiss}
          />

          <div className="space-y-6 sm:space-y-8">
          <section
            className={`sf-card bg-white px-4 py-5 sm:px-5 ${
              highlightMissing === "email" ? "ring-1 ring-ink/25" : ""
            }`}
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
            className={`sf-card bg-white px-4 py-5 sm:px-5 ${
              highlightMissing === "address" ? "ring-1 ring-ink/25" : ""
            }`}
          >
            <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                  Ship to
                </p>
                <h2 className="mt-1 font-serif text-xl text-ink sm:text-2xl">
                  Delivery address
                </h2>
                <p className="mt-1.5 text-[13px] text-ink/45">
                  Must match{" "}
                  <strong className="font-medium text-ink/70">
                    Ship to {market?.name}
                  </strong>
                  {market?.countryCodes?.length
                    ? ` (${market.countryCodes.map((c) => countryName(c)).join(", ")})`
                    : ""}
                  .
                </p>
              </div>
              {addresses.length > 0 || eligibleAddresses.length === 0 ? (
                <button
                  type="button"
                  className="shrink-0 self-start border border-ink/15 px-3 py-2 text-[11px] font-medium uppercase tracking-[0.14em] text-ink transition hover:border-ink"
                  onClick={() => setAddressModalOpen(true)}
                >
                  + New address
                </button>
              ) : null}
            </div>
            {eligibleAddresses.length > 0 ? (
              <div className="space-y-2">
                {eligibleAddresses.map((a) => {
                  const selected = addressId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAddressId(a.id)}
                      className={`w-full border px-3 py-3.5 text-left transition sm:px-4 ${
                        selected
                          ? "border-ink bg-[#fafafa]"
                          : "border-ink/10 bg-white hover:border-ink/25"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                            selected ? "bg-ink" : "bg-ink/20"
                          }`}
                          aria-hidden
                        />
                        <div className="min-w-0">
                          <p className="text-[14px] font-medium text-ink">
                            {a.fullName}
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed text-ink/55">
                            {a.addressLine1}
                            {a.addressLine2 ? `, ${a.addressLine2}` : ""}, {a.city}
                            {a.state ? `, ${a.state}` : ""} {a.pincode}
                            {a.countryCode
                              ? ` · ${a.countryCode.toUpperCase()}`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-[12px] text-ink/40">{a.phone}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="border border-dashed border-ink/20 bg-[#fafafa] px-4 py-8 text-center">
                <p className="text-sm text-ink/50">
                  {ineligibleAddresses.length > 0
                    ? `No saved address for ${market?.name ?? "this market"}.`
                    : "No saved address yet."}
                </p>
                <button
                  type="button"
                  className="cta-link mt-5 w-full sm:w-auto"
                  onClick={() => setAddressModalOpen(true)}
                >
                  Add delivery address
                </button>
              </div>
            )}
            {ineligibleAddresses.length > 0 ? (
              <div className="mt-8 border-t border-ink/10 pt-6">
                <p className="text-[12px] font-medium text-ink/55">
                  Saved for other regions — not available while Ship to{" "}
                  {market?.name} is selected
                </p>
                <ul className="mt-3 space-y-2">
                  {ineligibleAddresses.map((a) => {
                    const alt = findMarketForCountry(
                      markets,
                      a.countryCode || "IN",
                    );
                    return (
                      <li
                        key={a.id}
                        className="rounded border border-ink/10 bg-paper-muted/30 px-3 py-3 text-[12px] text-ink/55"
                      >
                        <p className="font-medium text-ink/70">{a.fullName}</p>
                        <p className="mt-0.5">
                          {a.city}
                          {a.countryCode
                            ? ` · ${countryName(a.countryCode)}`
                            : ""}
                        </p>
                        {alt ? (
                          <button
                            type="button"
                            className="mt-2 text-[11px] font-medium uppercase tracking-[0.12em] text-ink underline"
                            onClick={() => setMarket(alt.handle)}
                          >
                            Ship to {alt.name} to use this address
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {addressCountryMismatch ? (
              <p className="mt-4 text-[13px] text-ink/70">
                Selected address does not match Ship to. Pick an address above or
                change region in the header.
              </p>
            ) : null}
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
              makeDefault={eligibleAddresses.length === 0}
              onSaved={(saved) => {
                setAddressId(saved.id);
                setHighlightMissing(null);
              }}
            />
          </section>
          </div>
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
          offerScopeLabel={offerScope}
          shipping={shippingEstimate}
          total={total}
          freeShipAt={indiaDelivery ? freeShipMin : undefined}
          afterDiscount={afterDiscount}
          flatShipFee={listShipFee}
          deliveryPincode={address?.pincode ?? null}
          fulfillmentPlan={fulfillmentPlan}
          fulfillmentPlanLoading={planLoading && !fulfillmentPlan}
          fulfillmentPlanError={planError}
          onRetryFulfillmentPlan={() => {
            setPlanError(null);
            setPlanRetry((n) => n + 1);
          }}
          onRemoveUnavailable={(line) => {
            removeItem(line.productId, line.size);
            toast("Item removed from bag", "success");
          }}
          returnWindowDays={returnWindowDays}
          paymentMethods={paymentMethods}
          showTrustStrip
          footer={
            <div className="hidden lg:block">
              {error === "stock" ? (
                <div className="mb-4 text-[13px] text-ink">
                  <p>{stockDetail || payBlockReason || "Stock changed while you were checking out."}</p>
                  <button
                    type="button"
                    className="mt-2 text-[11px] uppercase tracking-[0.16em] text-ink/50 underline-offset-2 hover:text-ink hover:underline"
                    onClick={() => {
                      setError(null);
                      setStockDetail(null);
                    }}
                  >
                    Review items above
                  </button>
                </div>
              ) : error ? (
                <p className="mb-4 text-[12px] text-ink/70">{error}</p>
              ) : loading && payLabel ? (
                <p
                  className="mb-4 text-[12px] text-ink/55"
                  role="status"
                  aria-live="polite"
                >
                  {payLabel}
                </p>
              ) : !loading && payDisabled && payBlockReason ? (
                <div className="mb-4 text-[12px] text-ink/70" role="status">
                  <p>{payBlockReason}</p>
                  {planError ? (
                    <button
                      type="button"
                      className="mt-2 text-[11px] uppercase tracking-[0.14em] text-ink/50 underline-offset-2 hover:text-ink hover:underline"
                      onClick={() => {
                        setPlanError(null);
                        setPlanRetry((n) => n + 1);
                      }}
                    >
                      Retry
                    </button>
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                disabled={payDisabled && !loading}
                className="cta-link cta-link-block w-full disabled:opacity-70"
                onClick={() => void placeOrder()}
              >
                <BusyContent busy={loading} tone="light">
                  {loading && payLabel ? payLabel : `Pay ${formatPrice(total)}`}
                </BusyContent>
              </button>
              {!payDisabled && !loading ? (
                <p className="mt-3 text-center text-[11px] text-ink/35">
                  Secure Razorpay checkout
                </p>
              ) : null}
            </div>
          }
        />
      </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 max-w-[100vw] overflow-x-clip border-t border-ink/10 bg-white px-4 py-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        {error === "stock" && stockDetail ? (
          <p className="mb-2 line-clamp-3 text-[11px] text-ink/80">{stockDetail}</p>
        ) : error && error !== "stock" ? (
          <p className="mb-2 line-clamp-2 text-[11px] text-ink/65">{error}</p>
        ) : loading && payLabel ? (
          <p
            className="mb-2 text-[11px] text-ink/65"
            role="status"
            aria-live="polite"
          >
            {payLabel}
          </p>
        ) : !loading && payDisabled && payBlockReason ? (
          <div className="mb-2 text-[11px] text-ink/65" role="status">
            <p className="line-clamp-2">{payBlockReason}</p>
            {planError ? (
              <button
                type="button"
                className="mt-1 uppercase tracking-[0.12em] text-ink underline-offset-2 hover:underline"
                onClick={() => {
                  setPlanError(null);
                  setPlanRetry((n) => n + 1);
                }}
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="flex w-full items-center gap-3">
          <div className="min-w-0 flex-1">
            {discountPaise > 0 && offerScope ? (
              <p className="truncate text-[10px] uppercase tracking-[0.14em] text-ink/40">
                −{formatPrice(discountPaise / 100)} · {offerScope}
              </p>
            ) : (
              <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                Total
              </p>
            )}
            <p className="font-serif text-xl tabular-nums text-ink">
              {formatPrice(total)}
            </p>
          </div>
          <button
            type="button"
            disabled={payDisabled && !loading}
            className="btn-primary min-w-[9rem] !px-5 !py-3.5 disabled:opacity-70"
            onClick={() => void placeOrder()}
          >
            {loading && payLabel ? (
              <span className="inline-flex items-center justify-center gap-2">
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-current"
                  aria-hidden
                />
                {payStage === "waiting" ? "Waiting" : "Working"}
              </span>
            ) : (
              <BusyContent busy={false} tone="light">
                Pay
              </BusyContent>
            )}
          </button>
        </div>
      </div>
      <div className="h-24 lg:hidden" aria-hidden />
    </main>
    </>
  );
}
