import { redirect } from "next/navigation";

/** Legacy Master data → Products Metadata. */
export default function MasterDataRedirectPage() {
  redirect("/catalog/metadata");
}
