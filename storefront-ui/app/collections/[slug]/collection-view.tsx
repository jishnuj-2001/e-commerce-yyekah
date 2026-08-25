"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import ProductGrid from "@/components/product-grid";
import PlpLayout from "@/components/plp-layout";
import DocumentTitle from "@/components/document-title";
import { useCatalogPage } from "@/lib/use-catalog";
import { fetchContentMap } from "@/lib/customer-api";

function decodeCollectionSlug(slug: string) {
  try {
    return decodeURIComponent(slug).trim();
  } catch {
    return slug.trim();
  }
}

export default function CollectionView() {
  const params = useParams();
  const raw = typeof params.slug === "string" ? params.slug : "";
  const collectionName = useMemo(() => decodeCollectionSlug(raw), [raw]);
  const contentKey = `collection_${raw}`;
  const [intro, setIntro] = useState<string | null>(null);
  const [introReady, setIntroReady] = useState(false);

  const { items, loading, total } = useCatalogPage({
    collection: collectionName,
    pageSize: 24,
  });

  useEffect(() => {
    setIntroReady(false);
    void fetchContentMap()
      .then((map) => {
        const specific = map[contentKey] || map[`collection_${collectionName}`];
        setIntro(
          specific ||
            map.collections_intro ||
            `Pieces from the ${collectionName} collection.`,
        );
      })
      .catch(() => {
        setIntro(`Pieces from the ${collectionName} collection.`);
      })
      .finally(() => setIntroReady(true));
  }, [contentKey, collectionName]);

  return (
    <main className="page-enter">
      <DocumentTitle title={`${collectionName} · YYEKAH`} />
      <PlpLayout
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Collections", href: "/collections" },
          { label: collectionName },
        ]}
        title={collectionName}
        subtitle={intro ?? undefined}
        chromeLoading={!introReady || loading}
        count={
          !loading ? `${total} ${total === 1 ? "piece" : "pieces"}` : null
        }
      >
        <ProductGrid
          products={items}
          loading={loading}
          emptyTitle="No pieces in this collection yet."
          emptyBody="Browse the shop for other handcrafted pieces."
        />
      </PlpLayout>
    </main>
  );
}
