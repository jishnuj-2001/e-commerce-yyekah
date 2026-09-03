"use client";

import { PageHeader } from "@/components/ui-kit";
import { ModelsPanel } from "@/components/panels/models-panel";

export default function ModelsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Models"
        description="Reusable profiles for product pages. Contacts are internal — storefront shows name, photo, height, and attributes only."
      />
      <ModelsPanel />
    </div>
  );
}
