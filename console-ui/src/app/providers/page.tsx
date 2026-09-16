import { redirect } from "next/navigation";

export default function ProvidersRedirectPage() {
  redirect("/?tab=providers");
}
