import { ProductEditor } from "@/components/product-editor/product-editor";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function CatalogProductEditPage() {
  return <ProductEditor mode="edit" />;
}
