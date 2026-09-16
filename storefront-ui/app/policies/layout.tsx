import type { ReactNode } from "react";
import PolicyShell from "@/components/policy-shell";

export default function PoliciesLayout({ children }: { children: ReactNode }) {
  return <PolicyShell>{children}</PolicyShell>;
}
