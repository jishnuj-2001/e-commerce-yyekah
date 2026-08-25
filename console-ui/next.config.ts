import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
    ],
  },
};

export default nextConfig;
