"use client";

import { Suspense, type ReactNode } from "react";
import AccountSidebar from "@/components/account-sidebar";
import { AccountSidebarSkeleton } from "@/components/skeletons";

function SidebarFallback() {
  return <AccountSidebarSkeleton />;
}

export default function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-paper">
      <div className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 sm:py-10 md:px-10 lg:py-14">
        <div className="lg:grid lg:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] lg:gap-16 xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] xl:gap-20">
          <Suspense fallback={<SidebarFallback />}>
            <AccountSidebar />
          </Suspense>
          <div className="min-w-0">{children}</div>
        </div>
      </div>
    </div>
  );
}
