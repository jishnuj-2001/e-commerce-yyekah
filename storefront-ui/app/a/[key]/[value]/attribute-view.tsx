"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import ProductGrid from "@/components/product-grid";
import PlpLayout from "@/components/plp-layout";
import DocumentTitle from "@/components/document-title";
import { useCatalogPage } from "@/lib/use-catalog";
import { getFacetSchema } from "@/lib/catalog";
import { useEffect, useState } from "react";

function decodePart(raw: string) {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export default function AttributeView() {
  const params = useParams();
  const key = decodePart(
    typeof params.key === "string" ? params.key : "",
  ).toLowerCase();
  const value = decodePart(typeof params.value === "string" ? params.value : "");

  const [meta, setMeta] = useState<{
    attrLabel: string;
    valueLabel: string;
  }>({ attrLabel: key, valueLabel: value });

  useEffect(() => {
    if (!key) return;
    void getFacetSchema().then((schema) => {
      const def = schema.attributes.find((a) => a.key === key);
      const opt = def?.options.find(
        (o) =>
          o.value.toLowerCase() === value.toLowerCase() ||
          o.label.toLowerCase() === value.toLowerCase(),
      );
      setMeta({
        attrLabel: def?.label || key,
        valueLabel: opt?.label || value,
      });
    });
  }, [key, value]);

  const attrs = useMemo(
    () => (key && value ? { [key]: [value] } : undefined),
    [key, value],
  );

  const { items, loading, total } = useCatalogPage({
    attrs,
    pageSize: 24,
    sort: "featured",
  });

  const title = `${meta.valueLabel} · ${meta.attrLabel}`;

  return (
    <main className="page-enter">
      <DocumentTitle title={`${title} · YYEKAH`} />
      <PlpLayout
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/shop" },
          { label: meta.attrLabel, href: `/shop?attr.${key}=${encodeURIComponent(value)}` },
          { label: meta.valueLabel },
        ]}
        eyebrow={meta.attrLabel}
        title={meta.valueLabel}
        subtitle={`Pieces tagged ${meta.valueLabel.toLowerCase()} in our ${meta.attrLabel.toLowerCase()} edit.`}
        chromeLoading={loading}
        count={
          !loading ? `${total} ${total === 1 ? "piece" : "pieces"}` : null
        }
      >
        <ProductGrid
          products={items}
          loading={loading}
          emptyTitle={`No ${meta.valueLabel} pieces yet.`}
          emptyBody="Browse the shop for other handcrafted pieces."
        />
      </PlpLayout>
    </main>
  );
}
