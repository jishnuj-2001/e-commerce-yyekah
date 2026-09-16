import RetiredStaffPreviewPath from "./preview-client";

/** Placeholder for static export; CloudFront SPA rewrite serves real preview paths. */
export function generateStaticParams() {
  return [{ path: "_" }];
}

export default function RetiredStaffPreviewPage() {
  return <RetiredStaffPreviewPath />;
}
