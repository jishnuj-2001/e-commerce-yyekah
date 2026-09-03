"use client";

import { useRouter } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import { PageHeader, Panel, Tabs } from "@/components/ui-kit";
import { MetaobjectsPanel } from "@/components/panels/metaobjects-panel";
import { ROUTES } from "@/lib/routes";

export default function CatalogMetadataPage() {
  const router = useRouter();

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <div className="animate-fade-up">
        <PageHeader
          title="Metadata"
          description="Shopify-style product metadata: Audience, Fit, Fabric, Craft, and Models. Create entries here or inline on product create/edit."
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            value="metadata"
            onChange={(v) => {
              if (v === "products") router.push(ROUTES.catalog);
            }}
            options={[
              { value: "products", label: "All products" },
              { value: "metadata", label: "Metadata" },
            ]}
          />
          <div className="p-3 sm:p-4">
            <MetaobjectsPanel />
          </div>
        </Panel>
      </div>
    </RequireRole>
  );
}
