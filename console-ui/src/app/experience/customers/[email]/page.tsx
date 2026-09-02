import CustomerDetailView from "./customer-detail-view";

export function generateStaticParams() {
  return [{ email: "_" }];
}

export default function CustomerDetailPage() {
  return <CustomerDetailView />;
}
