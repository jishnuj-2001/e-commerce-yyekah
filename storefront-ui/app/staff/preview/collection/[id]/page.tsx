import StaffCollectionPreviewClient from "./preview-client";

/** Placeholder for static export; CloudFront SPA rewrite serves real collection ids. */
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function StaffCollectionPreviewByIdPage() {
  return <StaffCollectionPreviewClient />;
}
