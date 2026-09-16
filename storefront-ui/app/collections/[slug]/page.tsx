import CollectionSlugClient from "./collection-slug-client";

/** Placeholder for static export; CloudFront SPA rewrite serves real slugs. */
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function CollectionSlugPage() {
  return <CollectionSlugClient />;
}
