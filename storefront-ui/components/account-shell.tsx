"use client";

import { Suspense, type ReactNode } from "react";
import AccountSidebar from "@/components/account-sidebar";
import { AccountSidebarSkeleton } from "@/components/skeletons";

function SidebarFallback() {
  return <AccountSidebarSkeleton />;
}

export default function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div className="container-site page-enter py-6 sm:py-8 md:py-12">
      <div className="lg:grid lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[minmax(0,280px)_minmax(0,1fr)] xl:gap-12">
        <Suspense fallback={<SidebarFallback />}>
          <AccountSidebar />
        </Suspense>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
