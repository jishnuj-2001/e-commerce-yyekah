import { redirect } from "next/navigation";

export default function AuditRedirectPage() {
  redirect("/access?tab=audit");
}
