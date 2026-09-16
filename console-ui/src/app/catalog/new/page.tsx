"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FormSkeleton } from "@/components/ui-kit";
import { ProductEditor } from "@/components/product-editor/product-editor";

function NewProductInner() {
  const line = useSearchParams().get("line");
  return (
    <ProductEditor
      mode="create"
      initialLine={line === "originals" ? "originals" : "selects"}
    />
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <NewProductInner />
    </Suspense>
  );
}
