"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import ProductGrid from "@/components/product-grid";
import PlpLayout from "@/components/plp-layout";
import DocumentTitle from "@/components/document-title";
import { useCatalogPage } from "@/lib/use-catalog";
import { fetchBootstrap } from "@/lib/customer-api";
import { useMinHold } from "@/lib/await-at-least";

function decodeCategorySlug(slug: string) {
  try {
    return decodeURIComponent(slug).replace(/-/g, " ").trim();
  } catch {
    return slug.replace(/-/g, " ").trim();
  }
}

function matchCategory(decoded: string, labels: string[]) {
  const needle = decoded.toLowerCase();
  const exact = labels.find((l) => l.toLowerCase() === needle);
  if (exact) return exact;
  const spaced = labels.find(
    (l) => l.toLowerCase().replace(/\s+/g, " ") === needle,
  );
  if (spaced) return spaced;
  return decoded
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export default function CategoryView() {
  const params = useParams();
  const raw = typeof params.slug === "string" ? params.slug : "";
  const decoded = useMemo(() => decodeCategorySlug(raw), [raw]);
  const [labels, setLabels] = useState<string[]>([]);

  useEffect(() => {
    void fetchBootstrap().then((b) => {
      if (b?.categories?.length) setLabels(b.categories);
    });
  }, []);

  const categoryName = matchCategory(decoded, labels);

  const { items, loading, total } = useCatalogPage({
    category: categoryName,
    pageSize: 24,
  });
  const holding = useMinHold(!loading);
  const showSkel = loading || holding;

  return (
    <main className="page-enter">
      <DocumentTitle title={`${categoryName} · YYEKAH`} />
      <PlpLayout
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/shop" },
          { label: categoryName },
        ]}
        eyebrow="Category"
        title={categoryName}
        subtitle={`Handcrafted ${categoryName.toLowerCase()} from the atelier.`}
        chromeLoading={showSkel}
        count={
          !showSkel ? `${total} ${total === 1 ? "piece" : "pieces"}` : null
        }
      >
        <ProductGrid
          products={items}
          loading={showSkel}
          emptyTitle={`No ${categoryName} pieces yet.`}
          emptyBody="Browse the full shop for other handcrafted pieces."
        />
      </PlpLayout>
    </main>
  );
}
