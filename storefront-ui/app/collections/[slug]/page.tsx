import { notFound } from "next/navigation";
import { getCollectionBySlug } from "@/lib/collections-api";
import CollectionMagazine from "@/components/collection-magazine";

/** Placeholder for static export; CloudFront SPA rewrite serves real slugs. */
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default async function CollectionSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (slug === "_") {
    return notFound();
  }
  try {
    const collection = await getCollectionBySlug(slug);
    return <CollectionMagazine collection={collection} />;
  } catch {
    notFound();
  }
}
