"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Product } from "@/types";
import { MOCK_PRODUCTS } from "@/lib/mock-data";
import { getCatalogMarketHandle, isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";
import {
  CatalogPageParams,
  CatalogPageResult,
  getCatalogPage,
  getCatalogProduct,
  getCatalogProducts,
  isApiCatalogEnabled,
} from "@/lib/catalog";

function resolveCatalogMarket(storeHandle: string): string | undefined {
  const fromStore = storeHandle?.trim();
  if (fromStore) return fromStore;
  return getCatalogMarketHandle();
}

export function useCatalogProducts(opts?: { enabled?: boolean }) {
  const api = isApiCatalogEnabled();
  const enabled = opts?.enabled ?? true;
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const resolvedMarket = resolveCatalogMarket(marketHandle) ?? "";
  const canFetch =
    !isMarketsEnabled() || marketReady || Boolean(resolvedMarket);
  const [products, setProducts] = useState<Product[]>(
    api && enabled ? [] : MOCK_PRODUCTS,
  );
  const [loading, setLoading] = useState(api && enabled);

  useEffect(() => {
    if (!enabled) {
      setProducts([]);
      setLoading(false);
      return;
    }
    if (!api) {
      setProducts(MOCK_PRODUCTS);
      setLoading(false);
      return;
    }
    if (!canFetch) {
      setProducts([]);
      setLoading(true);
      return;
    }

    const market = resolvedMarket || undefined;
    let cancelled = false;
    setLoading(true);
    setProducts([]);

    getCatalogProducts(market)
      .then((list) => {
        if (!cancelled) {
          setProducts(list);
        }
      })
      .catch((err) => {
        console.error("[catalog] products load failed", err);
        if (!cancelled) {
          setProducts([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, enabled, canFetch, resolvedMarket]);

  return { products, loading };
}

export function useCatalogPage(params: CatalogPageParams) {
  const api = isApiCatalogEnabled();
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const resolvedMarket = resolveCatalogMarket(marketHandle) ?? "";
  const canFetch =
    !isMarketsEnabled() || marketReady || Boolean(resolvedMarket);
  const [result, setResult] = useState<CatalogPageResult>({
    items: api ? [] : MOCK_PRODUCTS,
    total: api ? 0 : MOCK_PRODUCTS.length,
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 24,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(api);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestId = useRef(0);
  const loadingMoreRef = useRef(false);
  const hasFetchedOnce = useRef(false);

  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    if (!api) {
      setLoading(false);
      return;
    }
    if (!canFetch) {
      setResult({
        items: [],
        total: 0,
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 24,
        totalPages: 1,
      });
      setLoading(true);
      return;
    }

    const market = resolvedMarket || undefined;
    let cancelled = false;
    const id = ++requestId.current;
    setLoading(true);
    setResult({
      items: [],
      total: 0,
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 24,
      totalPages: 1,
    });

    const delayMs = hasFetchedOnce.current ? 80 : 0;
    const timer = window.setTimeout(() => {
      getCatalogPage({ ...params, market })
        .then((page) => {
          if (cancelled || id !== requestId.current) return;
          hasFetchedOnce.current = true;
          setResult(page);
        })
        .catch((err) => {
          console.error("[catalog] page load failed", err);
          if (cancelled || id !== requestId.current) return;
          setResult({
            items: [],
            total: 0,
            page: params.page ?? 1,
            pageSize: params.pageSize ?? 24,
            totalPages: 1,
          });
        })
        .finally(() => {
          if (cancelled || id !== requestId.current) return;
          setLoading(false);
        });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // paramsKey is the stable serialization of params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, canFetch, resolvedMarket, api]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return result;
    if (result.page >= result.totalPages) return result;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const market = resolveCatalogMarket(marketHandle);
      const next = await getCatalogPage({
        ...params,
        page: result.page + 1,
        market,
      });
      const merged: CatalogPageResult = {
        ...next,
        items: [...result.items, ...next.items],
      };
      setResult(merged);
      return merged;
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [params, result, marketHandle]);

  return { ...result, loading, loadingMore, api, loadMore };
}

export function useCatalogProduct(id: string) {
  const api = isApiCatalogEnabled();
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");
  const resolvedMarket = resolveCatalogMarket(marketHandle) ?? "";
  const canFetch =
    !isMarketsEnabled() || marketReady || Boolean(resolvedMarket);
  const [product, setProduct] = useState<Product | undefined>(() =>
    api ? undefined : MOCK_PRODUCTS.find((p) => p.id === id),
  );
  const [loading, setLoading] = useState(api);

  useEffect(() => {
    if (!api) {
      setProduct(MOCK_PRODUCTS.find((p) => p.id === id));
      setLoading(false);
      return;
    }
    if (!canFetch) {
      setProduct(undefined);
      setLoading(true);
      return;
    }

    const market = resolvedMarket || undefined;
    let cancelled = false;
    setLoading(true);
    setProduct(undefined);

    getCatalogProduct(id, market)
      .then((p) => {
        if (!cancelled) {
          setProduct(p);
        }
      })
      .catch((err) => {
        console.error("[catalog] product load failed", err);
        if (!cancelled) {
          setProduct(undefined);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, api, canFetch, resolvedMarket]);

  return { product, loading };
}
