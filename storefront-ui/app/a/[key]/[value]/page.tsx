import AttributeView from "./attribute-view";

/** Placeholder for static export; CloudFront rewrites real key/value here. */
export function generateStaticParams() {
  return [{ key: "_", value: "_" }];
}

export default function AttributeLandingPage() {
  return <AttributeView />;
}
