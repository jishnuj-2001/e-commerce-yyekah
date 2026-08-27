"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ProductCard from "@/components/product-card";
import { formatINR } from "@/lib/format";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { useWishlistStore } from "@/store/wishlist";
import { useCatalogProducts } from "@/lib/use-catalog";
import { BusyContent } from "@/components/loader";
import BagOrderSummary from "@/components/bag-order-summary";
import { BagLinesSkeleton, RelatedSectionSkeleton } from "@/components/skeletons";
import { useAction } from "@/lib/use-action";
import { useRequireAuth } from "@/lib/use-require-auth";
import { toast } from "@/components/toast-host";
import { fetchBootstrap, quotePromotion } from "@/lib/customer-api";
import { fetchShippingQuote } from "@/lib/shipping-quote";
import { useAuthStore } from "@/store/auth";

const DEFAULT_FREE_SHIP_AT = 1000;
const DEFAULT_FLAT_SHIP = 99;

export default function CartPage() {
  const router = useRouter();
  const {
    items,
    updateQuantity,
    removeItem,
    getTotal,
    getItemCount,
    syncStockFromProducts,
    _hasHydrated,
  } = useCartStore();
  const wish = useWishlistStore();
  const { coupon, applyCoupon, openLogin, setPendingAfterLogin, loginOpen } =
    useUiStore();
  const { products: catalog, loading: catalogLoading } = useCatalogProducts();
  const [couponInput, setCouponInput] = useState(coupon || "");
  const [discountPaise, setDiscountPaise] = useState(0);
  const [discountLabel, setDiscountLabel] = useState<string | null>(null);
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [autoApplied, setAutoApplied] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const stockSynced = useRef(false);
  const [freeShipAt, setFreeShipAt] = useState(DEFAULT_FREE_SHIP_AT);
  const [flatShip, setFlatShip] = useState(DEFAULT_FLAT_SHIP);
  const [quotedListShip, setQuotedListShip] = useState<number | null>(null);
  const [quotedShip, setQuotedShip] = useState<number | null>(null);
  const { user, isLoggedIn, ready: authReady } = useAuthStore();
  const defaultAddr =
    user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0];
  const subtotal = getTotal();
  const itemCount = getItemCount();
  const subtotalPaise = Math.round(subtotal * 100);
  const discount = discountPaise / 100;
  const afterDiscount = Math.max(0, subtotal - discount);
  const afterDiscountPaise = Math.round(afterDiscount * 100);
  const shipping =
    quotedShip != null
      ? quotedShip / 100
      : afterDiscount >= freeShipAt || subtotal === 0
        ? 0
        : flatShip;
  const listShipFee =
    quotedListShip != null ? quotedListShip / 100 : flatShip;
  const total = afterDiscount + shipping;
  const couponAction = useAction(500);
  const checkoutAction = useAction(400);
  const requireAuth = useRequireAuth();
  const loggedIn = authReady && isLoggedIn();
  const guestGateOpened = useRef(false);
  const sawLoginOpen = useRef(false);

  // Guests: open login; after success land on /cart (then checkout if bag has items).
  useEffect(() => {
    if (!_hasHydrated || !authReady) return;
    if (isLoggedIn()) {
      guestGateOpened.current = false;
      sawLoginOpen.current = false;
      if (items.length > 0) router.replace("/checkout");
      return;
    }
    if (guestGateOpened.current) return;
    guestGateOpened.current = true;
    setPendingAfterLogin(() => {
      router.replace("/cart");
    });
    openLogin();
  }, [
    _hasHydrated,
    authReady,
    isLoggedIn,
    items.length,
    openLogin,
    router,
    setPendingAfterLogin,
    user?.id,
  ]);

  useEffect(() => {
    if (loginOpen) sawLoginOpen.current = true;
  }, [loginOpen]);

  // Dismissed login without signing in → back to browsing
  useEffect(() => {
    if (!_hasHydrated || !authReady || isLoggedIn()) return;
    if (loginOpen || !sawLoginOpen.current) return;
    router.replace("/shop");
  }, [_hasHydrated, authReady, isLoggedIn, loginOpen, router]);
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

  useEffect(() => {
    if (!_hasHydrated || catalogLoading || stockSynced.current) return;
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
    _hasHydrated,
    catalog,
    catalogLoading,
    items.length,
    syncStockFromProducts,
  ]);

  useEffect(() => {
    void fetchBootstrap().then((b) => {
      if (!b) return;
      setFreeShipAt(b.freeShippingMinPaise / 100);
      setFlatShip(b.flatShippingPaise / 100);
    });
  }, []);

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
        if (q.autoApplied && q.code && !coupon) {
          // keep store empty for auto — checkout will re-resolve
        }
      } catch {
        if (cancelled) return;
        if (coupon) {
          setDiscountPaise(0);
          setDiscountLabel(null);
          setAppliedCode(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subtotalPaise, coupon]);

  useEffect(() => {
    let cancelled = false;
    const pin = defaultAddr?.pincode?.replace(/\D/g, "").slice(0, 6);
    if (!isLoggedIn() || !pin || pin.length !== 6 || afterDiscountPaise <= 0) {
      setQuotedListShip(null);
      setQuotedShip(null);
      return;
    }
    void (async () => {
      try {
        const q = await fetchShippingQuote({
          toPin: pin,
          afterDiscountPaise,
          weightG: Math.max(500, items.length * 250),
        });
        if (cancelled) return;
        if (q.quoted && q.listPaise != null && q.chargedPaise != null) {
          setQuotedListShip(q.listPaise);
          setQuotedShip(q.chargedPaise);
        } else {
          setQuotedListShip(null);
          setQuotedShip(null);
        }
      } catch {
        if (!cancelled) {
          setQuotedListShip(null);
          setQuotedShip(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultAddr?.pincode, afterDiscountPaise, items.length, isLoggedIn]);

  const cartIds = useMemo(
    () => new Set(items.map((i) => i.productId)),
    [items],
  );
  const suggestions = catalog
    .filter((p) => !cartIds.has(p.id))
    .slice(0, 4);

  return (
    <main className="container-site py-6 md:py-8">
      <div className="stagger-children mx-auto max-w-6xl">
        {!_hasHydrated || !authReady ? (
          <BagLinesSkeleton />
        ) : !loggedIn ? (
          <div className="border border-cream-dark bg-white/70 px-6 py-16 text-center md:py-20">
            <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
              Shopping bag
            </p>
            <h1 className="mt-3 font-serif text-3xl md:text-4xl">
              Sign in to view your bag
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-sm text-muted">
              Guests can browse the shop. Sign in to save items and checkout.
            </p>
            <button
              type="button"
              className="btn-primary mt-8 !px-8"
              onClick={() => {
                setPendingAfterLogin(() => {
                  router.replace("/cart");
                });
                openLogin();
              }}
            >
              Sign in
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="border border-cream-dark bg-white/70 px-6 py-16 text-center md:py-20">
            <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
              Shopping bag
            </p>
            <h1 className="mt-3 font-serif text-3xl md:text-4xl">
              Your bag is empty
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-sm text-muted">
              The loom is waiting. Begin with an original.
            </p>
            <button
              type="button"
              className="btn-primary mt-8 !px-8"
              onClick={() => router.push("/shop")}
            >
              Start shopping
            </button>
          </div>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-cream-dark pb-4">
                <div>
                  <h1 className="font-serif text-3xl md:text-4xl">Your bag</h1>
                  <p className="mt-1 text-sm text-muted">
                    {itemCount} {itemCount === 1 ? "item" : "items"}
                  </p>
                </div>
                <Link
                  href="/shop"
                  className="text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
                >
                  Continue shopping →
                </Link>
              </div>

              <ul className="mt-5 divide-y divide-cream-dark border-y border-cream-dark">
                {items.map((item) => {
                  const available =
                    item.product.stock?.[item.size] ?? Number.POSITIVE_INFINITY;
                  const atMax =
                    Number.isFinite(available) && item.quantity >= available;
                  const low =
                    Number.isFinite(available) &&
                    available > 0 &&
                    available <= 3;
                  return (
                  <li
                    key={`${item.productId}-${item.size}`}
                    className="flex gap-4 py-5 sm:gap-5"
                  >
                    <Link
                      href={`/product/${item.productId}`}
                      className="relative h-28 w-[5.5rem] shrink-0 overflow-hidden bg-cream-muted sm:h-32 sm:w-24"
                    >
                      <Image
                        src={item.product.images[0]}
                        alt={item.product.name}
                        fill
                        className="object-cover transition duration-300 hover:scale-[1.03]"
                        sizes="96px"
                      />
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            href={`/product/${item.productId}`}
                            className="font-serif text-lg leading-snug transition hover:text-terracotta sm:text-xl"
                          >
                            {item.product.name}
                          </Link>
                          <p className="mt-1 text-xs text-muted">
                            {item.product.color} · Size {item.size}
                          </p>
                          {low ? (
                            <p className="mt-1 text-xs text-terracotta">
                              Only {available} left
                            </p>
                          ) : null}
                          <p className="mt-1.5 text-sm text-terracotta sm:hidden">
                            {formatINR(item.product.price * item.quantity)}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Remove from bag"
                          className="shrink-0 p-1 text-muted transition hover:text-ink"
                          onClick={() =>
                            removeItem(item.productId, item.size)
                          }
                        >
                          ✕
                        </button>
                      </div>

                      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
                        <div className="flex items-center gap-4">
                          <div className="flex items-center border border-cream-dark bg-white">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              className="px-2.5 py-1.5 text-sm transition hover:bg-cream-muted"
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
                            <span className="min-w-[1.75rem] text-center text-sm tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              disabled={atMax}
                              className="px-2.5 py-1.5 text-sm transition hover:bg-cream-muted disabled:cursor-not-allowed disabled:opacity-40"
                              onClick={() => {
                                const r = updateQuantity(
                                  item.productId,
                                  item.size,
                                  item.quantity + 1,
                                );
                                if (r.clamped) {
                                  toast(
                                    `Only ${available} left in this size`,
                                    "error",
                                  );
                                }
                              }}
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className="text-[11px] uppercase tracking-widest text-muted transition hover:text-terracotta"
                            onClick={() => {
                              requireAuth(() => {
                                wish.toggle(item.product);
                                removeItem(item.productId, item.size);
                                toast("Moved to wishlist");
                              });
                            }}
                          >
                            Save for later
                          </button>
                        </div>

                        <div className="hidden text-right sm:block">
                          <p className="font-serif text-lg text-terracotta">
                            {formatINR(item.product.price * item.quantity)}
                          </p>
                          {item.product.compareAtPrice && (
                            <p className="text-xs text-muted line-through">
                              {formatINR(
                                item.product.compareAtPrice * item.quantity,
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                  );
                })}
              </ul>
            </div>

            <BagOrderSummary
              mode="bag"
              itemCount={itemCount}
              items={items}
              subtotal={subtotal}
              discount={discount}
              discountLabel={discountLabel}
              appliedCode={appliedCode}
              autoApplied={autoApplied}
              discountPaise={discountPaise}
              shipping={shipping}
              total={total}
              freeShipAt={freeShipAt}
              afterDiscount={afterDiscount}
              flatShipFee={listShipFee}
              deliveryPincode={defaultAddr?.pincode}
              deliverySummary={
                defaultAddr
                  ? {
                      fullName: defaultAddr.fullName,
                      city: defaultAddr.city,
                      pincode: defaultAddr.pincode,
                      phone: defaultAddr.phone,
                    }
                  : null
              }
              couponInput={couponInput}
              onCouponInputChange={setCouponInput}
              onApplyCoupon={(code) => couponAction.run(() => applyCouponCode(code))}
              onRemoveCoupon={removeCoupon}
              couponPending={couponAction.pending}
              couponError={couponError}
              footer={
                <>
                  <button
                    type="button"
                    className="btn-primary w-full disabled:opacity-70"
                    disabled={checkoutAction.pending}
                    onClick={() =>
                      checkoutAction.run(async () => {
                        requireAuth(() => {
                          router.push("/checkout");
                        });
                      })
                    }
                  >
                    <BusyContent busy={checkoutAction.pending} tone="light">
                      Secure checkout
                    </BusyContent>
                  </button>
                </>
              }
            />
          </div>
        )}

        {items.length > 0 ? (
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-cream-dark bg-cream/95 px-4 py-3 backdrop-blur-sm lg:hidden">
            <div className="mx-auto flex max-w-lg items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-widest text-muted">
                  Total · {itemCount} {itemCount === 1 ? "item" : "items"}
                </p>
                <p className="font-serif text-lg text-terracotta">
                  {formatINR(total)}
                </p>
              </div>
              <button
                type="button"
                className="btn-primary !px-5 !py-3 disabled:opacity-70"
                disabled={checkoutAction.pending}
                onClick={() =>
                  checkoutAction.run(async () => {
                    requireAuth(() => {
                      router.push("/checkout");
                    });
                  })
                }
              >
                <BusyContent busy={checkoutAction.pending} tone="light">
                  Checkout
                </BusyContent>
              </button>
            </div>
          </div>
        ) : null}
        {items.length > 0 ? <div className="h-20 lg:hidden" aria-hidden /> : null}

        {(catalogLoading || suggestions.length > 0) && (
          <section className="mt-12 border-t border-cream-dark pt-8 pb-6">
            {catalogLoading && suggestions.length === 0 ? (
              <RelatedSectionSkeleton count={4} />
            ) : (
              <>
                <div className="mb-5 flex items-end justify-between gap-4">
                  <h2 className="font-serif text-2xl">You might also like</h2>
                  <Link
                    href="/shop"
                    className="text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
                  >
                    Shop all →
                  </Link>
                </div>
                <div className="stagger-children grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
                  {suggestions.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
