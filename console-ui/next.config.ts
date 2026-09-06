import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@aws-sdk/client-cognito-identity-provider"],
  // Static export is for S3/CloudFront deploys. Skip it in `next dev` so
  // dynamic routes like /orders/[id] work without listing every id in
  // generateStaticParams (CloudFront still rewrites those to /orders/_.html).
  ...(process.env.NODE_ENV === "production" ? { output: "export" as const } : {}),
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "*.cloudfront.net",
      },
      {
        protocol: "https",
        hostname: "assets.dev.yyekah.com",
      },
      {
        protocol: "https",
        hostname: "assets.yyekah.com",
      },
    ],
  },
  async redirects() {
    return [
      { source: "/customers", destination: "/experience/customers", permanent: true },
      { source: "/announcements", destination: "/experience/announcements", permanent: true },
      { source: "/support", destination: "/experience/support", permanent: true },
      { source: "/promotions", destination: "/experience/offers", permanent: true },
      { source: "/providers", destination: "/settings/infrastructure", permanent: true },
      { source: "/settings/notifications", destination: "/settings/infrastructure", permanent: true },
      { source: "/audit", destination: "/access?tab=audit", permanent: true },
      { source: "/models", destination: "/collections?tab=models", permanent: true },
      { source: "/badges", destination: "/catalog?tab=metadata", permanent: true },
      { source: "/metaobjects", destination: "/catalog?tab=metadata", permanent: true },
      { source: "/master-data", destination: "/catalog?tab=metadata", permanent: true },
      { source: "/content", destination: "/settings/content", permanent: true },
      { source: "/settings", destination: "/settings/general", permanent: true },
      { source: "/settings/markets", destination: "/markets", permanent: true },
      { source: "/settings/locations", destination: "/warehouses", permanent: true },
      { source: "/settings/users", destination: "/access", permanent: true },
    ];
  },
};

export default nextConfig;
