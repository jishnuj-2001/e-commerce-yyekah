"use client";

import { Suspense, type ReactNode } from "react";
import AccountSidebar from "@/components/account-sidebar";
import { AccountSidebarSkeleton } from "@/components/skeletons";
import { useAuthStore } from "@/store/auth";

function SidebarFallback() {
  return <AccountSidebarSkeleton />;
}

export default function AccountShell({ children }: { children: ReactNode }) {
  const ready = useAuthStore((s) => s.ready);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const signedOut = ready && !isLoggedIn();

  return (
    <div className="account-shell min-h-[70vh]">
      <div className="mx-auto max-w-[1200px] px-4 py-5 sm:px-6 sm:py-10 md:px-10 lg:py-14">
        {signedOut ? (
          <div className="min-w-0">{children}</div>
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] xl:gap-12">
            <Suspense fallback={<SidebarFallback />}>
              <AccountSidebar />
            </Suspense>
            <div className="min-w-0 space-y-4">{children}</div>
          </div>
        )}
      </div>
    </div>
  );
}
