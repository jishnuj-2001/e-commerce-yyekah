import { redirect } from "next/navigation";

export default function MetaobjectsRedirectPage() {
  redirect("/catalog?tab=metadata");
}
