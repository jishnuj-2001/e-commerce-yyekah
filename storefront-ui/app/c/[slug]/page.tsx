import CategoryView from "./category-view";

/** Placeholder for static export; CloudFront rewrites real slugs here. */
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function CategoryLandingPage() {
  return <CategoryView />;
}
