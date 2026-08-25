import OrderView from "./order-view";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function AccountOrderPage() {
  return <OrderView />;
}
