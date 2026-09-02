import { Suspense } from "react";
import { KNOWN_MARKET_HANDLES } from "@/lib/markets";
import GoMarketClient from "./go-market-client";

/** Static export paths for market deep links (`/go/us`, etc.). */
export function generateStaticParams() {
  return [
    ...KNOWN_MARKET_HANDLES.map((handle) => ({ handle })),
    { handle: "_" },
  ];
}

function GoFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-6 text-[11px] uppercase tracking-[0.18em] text-ink/45">
      Loading…
    </div>
  );
}

export default async function GoMarketPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  return (
    <Suspense fallback={<GoFallback />}>
      <GoMarketClient handle={handle} />
    </Suspense>
  );
}
