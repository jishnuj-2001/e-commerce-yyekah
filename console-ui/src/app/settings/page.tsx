"use client";

import Link from "next/link";
import { RequireRole } from "@/components/require-role";
import { PageHeader, Panel } from "@/components/ui-kit";
import { SETTINGS_SECTIONS } from "./settings-config";

export default function SettingsIndexPage() {
  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        title="Settings"
        description="Store configuration, brand, checkout, and policies. Providers and staff access are linked from here."
      />
      <div className="max-w-2xl space-y-1">
        {SETTINGS_SECTIONS.map((section) => (
          <Link
            key={section.id}
            href={`/settings/${section.id}`}
            className="interactive group flex items-start justify-between gap-4 rounded-xl px-3 py-3 hover:bg-black/[0.03]"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink group-hover:text-terracotta">
                {section.title}
              </p>
              <p className="mt-0.5 text-xs text-muted">{section.description}</p>
            </div>
            <span className="mt-0.5 shrink-0 text-muted" aria-hidden>
              →
            </span>
          </Link>
        ))}
      </div>
      <Panel className="mt-6 max-w-2xl !py-3">
        <p className="text-xs text-muted">
          Email transport is env-driven — pause outbound on{" "}
          <Link href="/providers" className="text-ink-soft underline-offset-2 hover:underline">
            Providers
          </Link>
          . Staff roles live under{" "}
          <Link href="/access" className="text-ink-soft underline-offset-2 hover:underline">
            Access
          </Link>
          .
        </p>
      </Panel>
    </RequireRole>
  );
}
