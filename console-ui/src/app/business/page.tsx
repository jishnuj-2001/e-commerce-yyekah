import { redirect } from "next/navigation";

/** Business nav removed — Support + Finance replace it. */
export default function BusinessRedirectPage() {
  redirect("/support");
}
