import type { Metadata } from "next";
import type { ReactNode } from "react";
import AccountShell from "@/components/account-shell";
import AuthUnauthorizedRedirect from "@/components/auth-unauthorized-redirect";

export const metadata: Metadata = { title: "Account" };

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <AccountShell>
      <AuthUnauthorizedRedirect />
      {children}
    </AccountShell>
  );
}
