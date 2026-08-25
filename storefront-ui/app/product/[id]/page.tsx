import ProductView from "./product-view";

/** Placeholder for static export; CloudFront rewrites real IDs here. */
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function ProductPage() {
  return <ProductView />;
}
