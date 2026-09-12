"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Modal from "@/components/modal";
import { BusyContent, ROUTE_PROGRESS_BAR_ONLY_ATTR, setRouteBusyTarget } from "@/components/loader";
import { useFormatPrice } from "@/lib/use-format-price";
import { useRequireAuth } from "@/lib/use-require-auth";
import { lineStockHint } from "@/lib/bag-stock-hints";
import { productAvailableFor } from "@/lib/product-stock";
import { revalidateBagStock } from "@/lib/revalidate-bag-stock";
import { notifyBagStockSync } from "@/lib/bag-stock-notify";
import { useCartStore } from "@/store/cart";
import { useUiStore } from "@/store/ui";
import { BagLinesSkeleton, BagDrawerFooterSkeleton } from "@/components/skeletons";

function isCheckoutRoute(path: string) {
  return (
    path.startsWith("/checkout") ||
    path.startsWith("/payment") ||
    path.startsWith("/order-confirmation")
  );
}

export default function BagDrawer() {
  const formatPrice = useFormatPrice();
  const router = useRouter();
  const pathname = usePathname();
  const { bagOpen, closeBag } = useUiStore();
  const {
    items,
    updateQuantity,
    removeItem,
    getTotal,
    getItemCount,
    _hasHydrated,
  } = useCartStore();
  const requireAuth = useRequireAuth();
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [stockChecking, setStockChecking] = useState(false);
  const prevPathnameRef = useRef(pathname);
  const subtotal = getTotal();
  const itemCount = getItemCount();
  const onCheckout = pathname.startsWith("/checkout");

  // Prefetch checkout while bag is open — helps first navigation after dev reload.
  useEffect(() => {
    if (!bagOpen) return;
    router.prefetch("/checkout");
  }, [bagOpen, router]);

  // Revalidate ATP when bag opens and when the tab becomes visible again.
  useEffect(() => {
    if (!bagOpen || !_hasHydrated || items.length === 0) return;

    let cancelled = false;
    async function run(force: boolean) {
      setStockChecking(true);
      try {
        const result = await revalidateBagStock({ force });
        notifyBagStockSync(result);
      } finally {
        if (!cancelled) setStockChecking(false);
      }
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
  }, [bagOpen, _hasHydrated, items.length]);

  // Close only when navigation lands on checkout / payment — not when bag opens there.
  useEffect(() => {
    const prev = prevPathnameRef.current;
    if (pathname !== prev) {
      if (isCheckoutRoute(pathname)) {
        closeBag();
        setCheckoutBusy(false);
      }
      prevPathnameRef.current = pathname;
    }
  }, [pathname, closeBag]);

  // Safety: release busy state if soft navigation never commits (dev cold compile).
  useEffect(() => {
    if (!checkoutBusy) return;
    const t = window.setTimeout(() => setCheckoutBusy(false), 15000);
    return () => window.clearTimeout(t);
  }, [checkoutBusy]);

  async function goCheckout() {
    if (checkoutBusy) return;
    if (onCheckout) {
      closeBag();
      return;
    }
    setCheckoutBusy(true);
    try {
      const result = await revalidateBagStock({ force: true });
      notifyBagStockSync(result);
      if (useCartStore.getState().items.length === 0) {
        setCheckoutBusy(false);
        return;
      }
    } catch {
      /* still allow checkout — server re-checks ATP */
    }
    const started = requireAuth(() => {
      router.push("/checkout");
    });
    if (!started) setCheckoutBusy(false);
  }

  return (
    <Modal
      open={bagOpen}
      onClose={closeBag}
      variant="drawer"
      panelClassName="max-sm:h-[min(88dvh,100%)]"
      labelledBy="bag-drawer-title"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-ink/10 px-5 py-5">
          <div>
            <h2
              id="bag-drawer-title"
              className="font-serif text-2xl tracking-tight text-ink"
            >
              Bag
            </h2>
            {_hasHydrated && itemCount > 0 ? (
              <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-ink/40">
                {itemCount} {itemCount === 1 ? "piece" : "pieces"}
                {stockChecking ? " · Checking stock" : ""}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={closeBag}
            className="text-ink/40 transition hover:text-ink"
            aria-label="Close bag"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!_hasHydrated ? (
            <BagLinesSkeleton compact rows={3} />
          ) : items.length === 0 ? (
            <div className="skeleton-swap-in px-5 py-14 text-center">
              <p className="font-serif text-xl text-ink">Your bag is empty</p>
              <p className="mx-auto mt-2 max-w-xs text-sm text-muted">
                The loom is waiting. Browse the latest collection.
              </p>
              <button
                type="button"
                className="btn-modal-primary mt-8"
                disabled={checkoutBusy}
                onClick={(e) => {
                  setCheckoutBusy(true);
                  setRouteBusyTarget(e.currentTarget);
                  closeBag();
                  router.push("/shop");
                }}
              >
                <BusyContent busy={checkoutBusy}>Start shopping</BusyContent>
              </button>
            </div>
          ) : (
            <ul className="skeleton-swap-in divide-y divide-line">
              {items.map((item) => {
                const available = productAvailableFor(item.product, item.size);
                const atMax =
                  Number.isFinite(available) && item.quantity >= available;
                const hint = lineStockHint(available, item.quantity);
                return (
                  <li
                    key={`${item.productId}-${item.size}`}
                    className="flex gap-3 px-5 py-4"
                  >
                    <Link
                      href={`/product/${item.productId}`}
                      onClick={closeBag}
                      {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                      className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden bg-paper-muted"
                    >
                      {item.product.images[0] ? (
                        <Image
                          src={item.product.images[0]}
                          alt={item.product.name}
                          fill
                          className="object-cover"
                          sizes="72px"
                        />
                      ) : null}
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/product/${item.productId}`}
                            onClick={closeBag}
                            {...{ [ROUTE_PROGRESS_BAR_ONLY_ATTR]: "" }}
                            className="block truncate font-serif text-base text-ink hover:underline"
                          >
                            {item.product.name}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {item.product.color} · Size {item.size}
                          </p>
                          {hint ? (
                            <p className="mt-1 text-[11px] text-ink/70">
                              {hint}
                            </p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          aria-label="Remove from bag"
                          className="shrink-0 p-0.5 text-muted transition hover:text-ink"
                          onClick={() =>
                            removeItem(item.productId, item.size)
                          }
                        >
                          ✕
                        </button>
                      </div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                        <div className="flex items-center border border-line">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            className="px-2.5 py-1 text-sm transition hover:bg-paper-muted"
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
                            aria-label="Increase quantity"
                            className="px-2.5 py-1 text-sm transition hover:bg-paper-muted disabled:opacity-40"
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
                        <p className="text-sm tabular-nums text-ink">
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
          )}
        </div>

        {!_hasHydrated ? <BagDrawerFooterSkeleton /> : null}

        {_hasHydrated && items.length > 0 ? (
          <div className="shrink-0 drawer-footer-glass px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Subtotal
              </span>
              <span className="font-serif text-xl text-ink tabular-nums">
                {formatPrice(
                  subtotal,
                  items[0]?.product.currencyCode,
                )}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              Shipping &amp; taxes calculated at checkout
            </p>
            <div className="modal-footer-primary mt-4">
              <button
                type="button"
                className="btn-modal-primary"
                disabled={checkoutBusy}
                onClick={() => void goCheckout()}
              >
                <BusyContent busy={checkoutBusy} tone="light">
                  {onCheckout ? "Continue checkout" : "Checkout"}
                </BusyContent>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
