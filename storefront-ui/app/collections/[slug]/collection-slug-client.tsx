"use client";

import { useEffect, useState } from "react";
import { notFound, useParams } from "next/navigation";
import CollectionMagazine from "@/components/collection-magazine";
import { CollectionMagazineSkeleton } from "@/components/skeletons";
import {
  getCollectionBySlugClient,
  type PublicCollection,
} from "@/lib/collections-api";
import { isMarketsEnabled } from "@/lib/markets";
import { useMarketStore } from "@/store/market";

export default function CollectionSlugClient() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";
  const [collection, setCollection] = useState<
    PublicCollection | null | undefined
  >(undefined);
  const marketReady = useMarketStore((s) => !s.enabled || s.ready);
  const marketHandle = useMarketStore((s) => s.market?.handle ?? "");

  useEffect(() => {
    if (!slug || slug === "_") {
      setCollection(null);
      return;
    }
    if (isMarketsEnabled() && !marketReady) {
      setCollection(undefined);
      return;
    }
    let cancelled = false;
    setCollection(undefined);
    void getCollectionBySlugClient(slug, marketHandle || undefined)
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

  if (!slug || slug === "_") {
    notFound();
  }

  if (collection === undefined) {
    return <CollectionMagazineSkeleton />;
  }

  if (!collection) {
    notFound();
  }

  return <CollectionMagazine collection={collection} />;
}
