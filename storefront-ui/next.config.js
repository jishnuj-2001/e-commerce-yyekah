/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export for S3/CloudFront only — keep dynamic [id]/[slug] routes
  // working under `next dev` (prod still uses generateStaticParams + SPA rewrite).
  ...(process.env.NODE_ENV === 'production' ? { output: 'export' } : {}),
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'yyekah-products.s3.ap-south-1.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: '*.cloudfront.net',
      },
      {
        protocol: 'https',
        hostname: 'd2efygl3g5pghj.cloudfront.net',
      },
      {
        protocol: 'https',
        hostname: 'assets.dev.yyekah.com',
      },
      {
        protocol: 'https',
        hostname: 'assets.yyekah.com',
      },
    ],
  },
}

module.exports = nextConfig
