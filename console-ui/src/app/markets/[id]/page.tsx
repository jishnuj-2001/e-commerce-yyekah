import MarketDetailView from "./market-detail-view";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function MarketDetailPage() {
  return <MarketDetailView />;
}
