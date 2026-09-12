"use client";

import { useEffect, useState } from "react";
import { notFound, usePathname } from "next/navigation";
import CollectionMagazine from "@/components/collection-magazine";
import { CollectionMagazineSkeleton } from "@/components/skeletons";
import {
  getCollectionBySlugClient,
  type PublicCollection,
} from "@/lib/collections-api";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";
import { awaitAtLeast } from "@/lib/await-at-least";

/** Static export bakes params.slug as `_`; CloudFront keeps the real URL. */
function collectionSlugFromPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "collections" || !parts[1] || parts[1] === "_") return "";
  try {
    return decodeURIComponent(parts[1]);
  } catch {
    return parts[1];
  }
}

export default function CollectionSlugClient() {
  const pathname = usePathname();
  const pathSlug = collectionSlugFromPath(pathname);
  const [slug, setSlug] = useState<string | undefined>(undefined);
  const [collection, setCollection] = useState<
    PublicCollection | null | undefined
  >(undefined);
  const marketReady = useMarketStore((s) => s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");

  useEffect(() => {
    const live =
      typeof window !== "undefined"
        ? collectionSlugFromPath(window.location.pathname)
        : "";
    setSlug(live || pathSlug);
  }, [pathSlug]);

  useEffect(() => {
    if (slug === undefined) return;
    if (!slug) {
      setCollection(null);
      return;
    }
    if (isMarketsEnabled() && !marketReady) {
      setCollection(undefined);
      return;
    }
    let cancelled = false;
    setCollection(undefined);
    void awaitAtLeast(getCollectionBySlugClient(slug, marketHandle || undefined))
      .then((row) => {
        if (!cancelled) setCollection(row);
      })
      .catch(() => {
        if (!cancelled) setCollection(null);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, marketReady, marketHandle]);

  if (slug === undefined || collection === undefined) {
    return <CollectionMagazineSkeleton />;
  }

  if (!slug || !collection) {
    notFound();
  }

  return <CollectionMagazine collection={collection} />;
}
