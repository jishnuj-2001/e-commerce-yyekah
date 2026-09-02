import { redirect } from "next/navigation";

export default function BadgesRedirectPage() {
  redirect("/catalog?tab=metadata");
}
