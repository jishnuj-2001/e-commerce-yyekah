import { redirect } from "next/navigation";

/** Legacy Master data → Products Metadata tab. */
export default function MasterDataRedirectPage() {
  redirect("/catalog?tab=metadata");
}
