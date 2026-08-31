import SettingsSectionClient from "./settings-section-client";
import { SETTINGS_SECTIONS } from "../settings-config";

export function generateStaticParams() {
  return SETTINGS_SECTIONS.map((s) => ({ section: s.id }));
}

export default function SettingsSectionPage() {
  return <SettingsSectionClient />;
}
