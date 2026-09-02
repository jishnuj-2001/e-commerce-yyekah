import { redirect } from "next/navigation";

export default function ProvidersRedirectPage() {
  redirect("/settings/infrastructure");
}
