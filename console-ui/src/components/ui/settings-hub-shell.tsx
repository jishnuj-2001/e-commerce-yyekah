"use client";

import Link from "next/link";
import {
  SETTINGS_SECTIONS,
  type SettingsSectionId,
} from "@/app/settings/settings-config";
import { Spinner } from "@/components/loader";
import { useNavLoading } from "@/components/navigation-loading";
import { Panel } from "@/components/ui-kit";
import { settingsPath } from "@/lib/routes";

function tabHref(id: SettingsSectionId): string {
  const row = SETTINGS_SECTIONS.find((s) => s.id === id);
  if (row && "linkOut" in row && row.linkOut) return row.linkOut;
  return settingsPath(id);
}

export function SettingsHubShell({
  active,
  children,
}: {
  active: SettingsSectionId;
  children: React.ReactNode;
}) {
  const { isPendingHref } = useNavLoading();

  return (
    <Panel flush className="overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-start">
        <nav
          className="shrink-0 self-start border-b border-line sm:sticky sm:top-4 sm:w-48 sm:border-b-0 sm:border-r lg:w-52"
          aria-label="Settings sections"
          role="tablist"
        >
          <div className="flex gap-0.5 overflow-x-auto px-2 py-2 sm:flex-col sm:overflow-visible sm:px-2 sm:py-3">
            {SETTINGS_SECTIONS.map((tab) => {
              const href = tabHref(tab.id);
              const isActive = active === tab.id;
              const pending = isPendingHref(href);
              const highlighted = isActive || pending;

              return (
                <Link
                  key={tab.id}
                  href={href}
                  role="tab"
                  aria-selected={isActive}
                  aria-busy={pending || undefined}
                  className={`relative shrink-0 rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-200 sm:pr-8 ${
                    highlighted
                      ? "bg-[var(--accent-soft)] text-ink"
                      : "text-muted hover:bg-[var(--paper-deep)] hover:text-ink"
                  }`}
                >
                  {isActive ? (
                    <span
                      className="absolute inset-y-1.5 left-0 hidden w-0.5 rounded-full bg-[var(--accent)] sm:block"
                      aria-hidden
                    />
                  ) : null}
                  <span className="block truncate">{tab.title}</span>
                  <span
                    className="pointer-events-none absolute right-2 top-1/2 hidden h-3.5 w-3.5 -translate-y-1/2 items-center justify-center sm:inline-flex"
                    aria-hidden
                  >
                    {pending ? (
                      <Spinner size="sm" className="!text-[var(--accent)]" />
                    ) : null}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
        <div className="min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-5">{children}</div>
      </div>
    </Panel>
  );
}
