"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Product } from "@/types";
import { MOCK_PRODUCTS } from "@/lib/mock-data";
import {
  CatalogPageParams,
  CatalogPageResult,
  getCatalogPage,
  getCatalogProduct,
  getCatalogProducts,
  isApiCatalogEnabled,
} from "@/lib/catalog";

export function useCatalogProducts(opts?: { enabled?: boolean }) {
  const api = isApiCatalogEnabled();
  const enabled = opts?.enabled ?? true;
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
    let cancelled = false;
    setLoading(true);
    getCatalogProducts()
      .then((list) => {
        if (!cancelled) {
          setProducts(list);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("[catalog] products load failed", err);
        if (!cancelled) {
          setProducts([]);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, enabled]);

  return { products, loading };
}

export function useCatalogPage(params: CatalogPageParams) {
  const api = isApiCatalogEnabled();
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

  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    let cancelled = false;
    const id = ++requestId.current;
    setLoading(true);

    // Debounce rapid filter/URL churn so in-flight requests aren't cancelled mid-flight.
    const timer = window.setTimeout(() => {
      getCatalogPage(params)
        .then((page) => {
          if (cancelled || id !== requestId.current) return;
          setResult(page);
          setLoading(false);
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
          setLoading(false);
        });
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // paramsKey is the stable serialization of params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return result;
    if (result.page >= result.totalPages) return result;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = await getCatalogPage({
        ...params,
        page: result.page + 1,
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
  }, [params, result]);

  return { ...result, loading, loadingMore, api, loadMore };
}

export function useCatalogProduct(id: string) {
  const api = isApiCatalogEnabled();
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
    let cancelled = false;
    setLoading(true);
    setProduct(undefined);
    getCatalogProduct(id)
      .then((p) => {
        if (!cancelled) {
          setProduct(p);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("[catalog] product load failed", err);
        if (!cancelled) {
          setProduct(undefined);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id, api]);

  return { product, loading };
}
