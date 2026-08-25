import CollectionView from "./collection-view";

/** Placeholder for static export; CloudFront rewrites real slugs here. */
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function CollectionSlugPage() {
  return <CollectionView />;
}
