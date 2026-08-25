import PolicyView from "./policy-view";

export function generateStaticParams() {
  return [
    { slug: "returns" },
    { slug: "refunds" },
    { slug: "shipping" },
    { slug: "privacy" },
    { slug: "terms" },
    { slug: "grievance" },
  ];
}

export default function PolicyPage() {
  return <PolicyView />;
}
