"use client";

import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { RequireRole } from "@/components/require-role";
import { DashboardSkeleton } from "@/components/ui-kit";

export default function DashboardPage() {
  return (
    <RequireRole roles="staff">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardView />
      </Suspense>
    </RequireRole>
  );
}
