"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { StaffRole, canAccess, canPermission } from "@/lib/auth";

export function RequireRole({
  roles,
  permission,
  children,
}: {
  roles?: StaffRole[] | "staff";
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

  const allowed = permission
    ? canPermission(user, permission)
    : !roles || roles === "staff" || canAccess(user.role, roles);

  if (!allowed) {
    return (
      <div className="animate-fade-up rounded-[10px] border border-line bg-surface-solid p-6">
        <p className="text-lg font-semibold text-ink">Access limited</p>
        <p className="mt-2 text-sm text-muted">
          Your role cannot open this section.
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
    <RequireRole permission={permission}>
      {children}
    </RequireRole>
  );
}
