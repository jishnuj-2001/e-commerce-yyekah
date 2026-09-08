"use client";

import { Suspense } from "react";
import Link from "next/link";
import { RequireRole } from "@/components/require-role";
import { CampaignsPanel } from "@/components/panels/campaigns-panel";
import { Button, FormSkeleton, PageHeader } from "@/components/ui-kit";

function CampaignsPageInner() {
  return (
    <RequireRole permission="announcements">
      <PageHeader
        eyebrow="Experience"
        title="Email campaigns"
        description="SES announcement emails to opted-in shoppers with verified profile email. Not the storefront ticker — that is Announcements. Checkout discounts live under Offers."
        actions={
          <>
            <Link href="/experience/offers">
              <Button size="sm" variant="ghost">
                Offers
              </Button>
            </Link>
            <Link href="/experience/announcements">
              <Button size="sm" variant="ghost">
                Store bar
              </Button>
            </Link>
          </>
        }
      />
      <CampaignsPanel />
    </RequireRole>
  );
}

export default function ExperienceCampaignsPage() {
  return (
    <Suspense fallback={<FormSkeleton rows={4} />}>
      <CampaignsPageInner />
    </Suspense>
  );
}
