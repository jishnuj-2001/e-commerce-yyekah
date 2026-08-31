"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  FormSkeleton,
  SegmentedControl,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";

type FieldDef = {
  key: string;
  label: string;
  rows?: number;
  helper?: string;
};

const SECTIONS: {
  id: string;
  title: string;
  blurb: string;
  fields: FieldDef[];
}[] = [
  {
    id: "announcement",
    title: "Announcement",
    blurb: "Top bar copy (also in Settings → General).",
    fields: [],
  },
  {
    id: "about",
    title: "About",
    blurb: "Commitment copy for /about. Settings → Brand about body takes priority when set.",
    fields: [
      {
        key: "about_body",
        label: "About body",
        rows: 8,
        helper: "Storefront About page paragraph.",
      },
    ],
  },
  {
    id: "policies",
    title: "Policies",
    blurb:
      "Legal pages under /policies/[slug]. PDP summary is the short strip on product pages.",
    fields: [
      {
        key: "policy_pdp_summary",
        label: "PDP trust line",
        rows: 2,
        helper: "Short checkout trust line on product pages.",
      },
      { key: "policy_returns", label: "Returns policy", rows: 6 },
      { key: "policy_refunds", label: "Refunds policy", rows: 5 },
      { key: "policy_shipping", label: "Shipping policy", rows: 5 },
      { key: "policy_privacy", label: "Privacy policy", rows: 5 },
      { key: "policy_terms", label: "Terms of use", rows: 5 },
      { key: "policy_grievance", label: "Grievance redressal", rows: 4 },
    ],
  },
];

const ALL_KEYS = SECTIONS.flatMap((s) => s.fields.map((f) => f.key));

export default function ContentPage() {
  const toast = useToast();
  const [map, setMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sectionId, setSectionId] = useState(SECTIONS[1].id);
  const [returnWindowDays, setReturnWindowDays] = useState<number | null>(null);

  useEffect(() => {
    consoleApi
      .listContent()
      .then((rows) => {
        const m: Record<string, string> = {};
        for (const r of rows) m[r.key] = r.value;
        setMap(m);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    consoleApi
      .getSettings()
      .then((s) => setReturnWindowDays(s.returnWindowDays))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setBusy(true);
    try {
      for (const key of ALL_KEYS) {
        await consoleApi.upsertContent(key, map[key] || "");
      }
      toast.success("Content saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const section = SECTIONS.find((s) => s.id === sectionId) ?? SECTIONS[0];

  return (
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Marketing"
        title="Content"
        description="Edit shop copy without a deploy. Offers and banners live under Marketing → Offers."
      />

      {loading ? (
        <FormSkeleton rows={4} />
      ) : (
        <div className="max-w-3xl">
          <SegmentedControl
            className="mb-4"
            value={sectionId}
            onChange={setSectionId}
            options={SECTIONS.map((s) => ({
              value: s.id,
              label: s.title,
            }))}
          />

          <Panel>
            <PanelHeader title={section.title} description={section.blurb} />
            {section.id === "policies" && returnWindowDays != null ? (
              <p className="mb-4 rounded-md border border-line bg-cream-muted/60 px-3 py-2 text-sm text-ink-soft">
                Live return window from Settings:{" "}
                <strong className="text-ink">{returnWindowDays} days</strong>.
                Mirror that number in Returns / PDP copy. Change the window in{" "}
                <Link
                  href="/settings"
                  className="font-medium text-terracotta hover:underline"
                >
                  Settings
                </Link>
                .
              </p>
            ) : null}
            {section.id === "announcement" ? (
              <p className="text-sm text-ink-soft">
                Change the announcement bar in{" "}
                <Link
                  href="/settings"
                  className="font-medium text-terracotta hover:underline"
                >
                  Settings
                </Link>
                .
              </p>
            ) : (
              <div className="space-y-4">
                {section.fields.map(({ key, label, rows, helper }) => (
                  <label key={key} className="block">
                    <FieldLabel>{label}</FieldLabel>
                    <textarea
                      rows={rows ?? 2}
                      value={map[key] || ""}
                      onChange={(e) =>
                        setMap({ ...map, [key]: e.target.value })
                      }
                      className="field field-textarea"
                    />
                    {helper ? (
                      <p className="mt-1 text-[11px] text-muted">{helper}</p>
                    ) : null}
                  </label>
                ))}
              </div>
            )}
          </Panel>

          {section.id !== "announcement" ? (
            <div className="sticky-save">
              <p className="mr-auto text-xs text-muted">
                Saves all content sections.
              </p>
              <Button loading={busy} onClick={save}>
                Save content
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </RequireRole>
  );
}
