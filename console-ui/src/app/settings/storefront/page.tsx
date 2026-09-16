"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  DataPanel,
  PageHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { useStoreSettings } from "../use-store-settings";

export default function SettingsStorefrontPage() {
  const { form, loading, pending, saveToggle } = useStoreSettings();
  const [announcementCount, setAnnouncementCount] = useState<number | null>(
    null,
  );
  const [bootstrapOk, setBootstrapOk] = useState<boolean | null>(null);

  const verifyBootstrap = useCallback(() => {
    consoleApi
      .getStorefrontBootstrap()
      .then((b) => {
        setBootstrapOk(
          Boolean(b.reviewsEnabled) === form.reviewsEnabled &&
            Boolean(b.showInterestEnabled) === form.showInterestEnabled &&
            Boolean(b.cookieBannerEnabled) === form.cookieBannerEnabled,
        );
      })
      .catch(() => setBootstrapOk(null));
  }, [form.reviewsEnabled, form.showInterestEnabled, form.cookieBannerEnabled]);

  useEffect(() => {
    consoleApi
      .listStorefrontAnnouncements()
      .then((rows) => setAnnouncementCount(rows.filter((r) => r.active).length))
      .catch(() => setAnnouncementCount(null));
  }, []);

  useEffect(() => {
    verifyBootstrap();
  }, [verifyBootstrap]);

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading storefront…" />
      </RequireRole>
    );
  }

  const features = [
    {
      key: "reviewsEnabled" as const,
      label: "Product reviews",
      hint: "Patrons section on product pages",
    },
    {
      key: "showInterestEnabled" as const,
      label: "Show interest",
      hint: "Demand signal on sold-through sizes",
    },
    {
      key: "cookieBannerEnabled" as const,
      label: "Cookie banner",
      hint: "Consent strip for analytics cookies",
    },
  ];

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Storefront"
        description="What shoppers see on the live site. Announcements and campaigns live under Experience."
        actions={
          <>
            <Link href={ROUTES.announcements}>
              <Button size="sm" variant="secondary">
                Announcements
              </Button>
            </Link>
            <Link href={ROUTES.campaigns}>
              <Button size="sm" variant="secondary">
                Campaigns
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Reviews"
          value={form.reviewsEnabled ? "On" : "Off"}
          tone={form.reviewsEnabled ? "success" : "default"}
        />
        <StatTile
          label="Show interest"
          value={form.showInterestEnabled ? "On" : "Off"}
          tone={form.showInterestEnabled ? "success" : "default"}
        />
        <StatTile
          label="Cookie banner"
          value={form.cookieBannerEnabled ? "On" : "Off"}
        />
        <StatTile
          label="Live bar"
          value={
            announcementCount == null ? "—" : String(announcementCount)
          }
          hint="Active announcement lines"
          href={ROUTES.announcements}
        />
      </div>

      <DataPanel
        className="mt-4"
        title="Features"
        description="Toggles save immediately and round-trip through storefront bootstrap."
        actions={
          bootstrapOk != null ? (
            <SoftBadge tone={bootstrapOk ? "olive" : "gold"}>
              {bootstrapOk ? "Bootstrap in sync" : "Bootstrap mismatch"}
            </SoftBadge>
          ) : null
        }
      >
        <table className="console-table">
          <thead>
            <tr>
              <th>Feature</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {features.map((row) => (
              <tr key={row.key}>
                <td>
                  <p className="font-medium text-ink">{row.label}</p>
                  <p className="text-xs text-muted">{row.hint}</p>
                </td>
                <td>
                  <SoftBadge tone={form[row.key] ? "olive" : undefined}>
                    {form[row.key] ? "On" : "Off"}
                  </SoftBadge>
                </td>
                <td className="text-right">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={pending === row.key}
                    onClick={() => void saveToggle(row.key, !form[row.key])}
                  >
                    {form[row.key] ? "Turn off" : "Turn on"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataPanel>
    </RequireRole>
  );
}
