"use client";



import { Suspense } from "react";

import { RequireRole } from "@/components/require-role";

import { CampaignsPanel } from "@/components/panels/campaigns-panel";

import { FormSkeleton, PageHeader } from "@/components/ui-kit";



function CampaignsPageInner() {

  return (

    <RequireRole roles={["OWNER", "ADMIN"]}>

      <PageHeader

        eyebrow="Experience"

        title="Email campaigns"

        description="Send announcement emails to opted-in customers. Templates can pull copy from live offers."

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


