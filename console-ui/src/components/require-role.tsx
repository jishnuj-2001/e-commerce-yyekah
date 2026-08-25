"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { StaffRole, canAccess, canPermission } from "@/lib/auth";

export function RequireRole({
  roles,
  permission,
  children,
}: {
  roles: StaffRole[] | "staff";
  permission?: string;
  children: React.ReactNode;
}) {
  const { user, ready } = useAuth();
  const router = useRouter();

  if (!ready) return null;
  if (!user) {
    router.replace("/login");
    return null;
  }
  if (!canAccess(user.role, roles) || (permission && !canPermission(user, permission))) {
    return (
      <div className="animate-fade-up rounded-sm border border-terracotta/25 bg-terracotta/5 p-6">
        <p className="text-lg font-semibold text-ink">Access limited</p>
        <p className="mt-2 text-sm text-muted">
          Your role ({user.role}) cannot open this section.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: React.ReactNode;
}) {
  return (
    <RequireRole roles="staff" permission={permission}>
      {children}
    </RequireRole>
  );
}
