"use client";

import {
  SETTINGS_SECTIONS,
  type SettingsSectionId,
} from "@/app/settings/settings-config";
import { Panel, PanelHeader, SoftBadge } from "@/components/ui-kit";

type Badge = {
  label: string;
  tone?: "olive" | "gold" | "danger" | "terracotta";
};

export function SettingsSectionHeader({
  section,
  badges,
  actions,
}: {
  section: SettingsSectionId;
  badges?: Badge[];
  actions?: React.ReactNode;
}) {
  const meta = SETTINGS_SECTIONS.find((s) => s.id === section);
  if (!meta) return null;

  return (
    <Panel>
      <PanelHeader
        title={meta.title}
        description={meta.description}
        actions={
          actions ?? (
            badges?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {badges.map((b) => (
                  <SoftBadge key={b.label} tone={b.tone}>
                    {b.label}
                  </SoftBadge>
                ))}
              </div>
            ) : undefined
          )
        }
      />
    </Panel>
  );
}
