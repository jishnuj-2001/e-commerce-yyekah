import { redirect } from "next/navigation";

/** Static-export safe redirect for legacy /settings/notifications bookmarks. */
export default function LegacyNotificationsSettingsPage() {
  redirect("/settings/infrastructure");
}
