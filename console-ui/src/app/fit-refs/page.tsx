"use client";

import { PageHeader } from "@/components/ui-kit";
import { FitRefsPanel } from "@/components/panels/models-panel";

export default function FitRefsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Fit refs"
        description="Ops-only sizing references. Square photos and custom attributes — never shown on the storefront."
      />
      <FitRefsPanel />
    </div>
  );
}
