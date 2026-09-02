import SettingsSectionClient from "./settings-section-client";
import { SETTINGS_SECTIONS } from "../settings-config";

export function generateStaticParams() {
  return SETTINGS_SECTIONS.filter(
    (s) => !("linkOut" in s && s.linkOut),
  ).map((s) => ({ section: s.id }));
}

export default function SettingsSectionPage() {
  return <SettingsSectionClient />;
}
