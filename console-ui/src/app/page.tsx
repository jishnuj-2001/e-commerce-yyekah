"use client";

import { DashboardView } from "@/components/dashboard/dashboard-view";
import { RequireRole } from "@/components/require-role";

export default function DashboardPage() {
  return (
    <RequireRole roles="staff">
      <DashboardView />
    </RequireRole>
  );
}
