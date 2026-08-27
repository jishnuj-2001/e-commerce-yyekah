"use client";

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
    blurb: "Top bar copy on the storefront (also editable in Settings).",
    fields: [],
  },
  {
    id: "home",
    title: "Home",
    blurb:
      "Homepage strips. Carousel slides are managed under Promotions → Banners.",
    fields: [
      {
        key: "home_hero_title",
        label: "Craft strip title",
        helper: "Shown on the home craft panel and footer tagline.",
      },
      {
        key: "home_hero_body",
        label: "Craft strip body",
        rows: 4,
        helper: "Shown on the home craft panel and footer blurb.",
      },
      { key: "home_featured_title", label: "Featured strip title" },
      {
        key: "home_handpicked_title",
        label: "Selects / handpicked title",
      },
    ],
  },
  {
    id: "craft",
    title: "Craft",
    blurb: "Brand purpose page — brochure-aligned About / Craft copy.",
    fields: [
      {
        key: "about_body",
        label: "Craft / About body",
        rows: 6,
        helper: "Used as the Craft page Purpose paragraph.",
      },
    ],
  },
  {
    id: "journal",
    title: "Journal & lines",
    blurb: "Journal page CMS + intros for Originals, Selects, and collections.",
    fields: [
      {
        key: "journal_intro",
        label: "Journal intro",
        rows: 3,
        helper: "Hero paragraph on /journal.",
      },
      {
        key: "journal_stories",
        label: "Journal stories (JSON)",
        rows: 8,
        helper:
          'Array of { "title", "line", "img" }. Empty → built-in brochure stories.',
      },
      {
        key: "journal_values",
        label: "Journal values (JSON)",
        rows: 4,
        helper: 'JSON string array e.g. ["Craftsmanship","Handmade"]. Empty → defaults.',
      },
      {
        key: "originals_intro",
        label: "Originals intro",
        rows: 3,
        helper: "Originals page hero + home Originals panel.",
      },
      {
        key: "handpicked_intro",
        label: "Selects intro",
        rows: 3,
        helper: "Selects page hero + home Selects panel.",
      },
      { key: "collections_intro", label: "Collections intro", rows: 3 },
    ],
  },
  {
    id: "merch",
    title: "Merchandising",
    blurb: "Curated product ID lists for home strips and the Selects page.",
    fields: [
      {
        key: "merch_home_featured",
        label: "Home featured product IDs",
        rows: 3,
        helper: 'JSON array e.g. ["cuid1","cuid2"]',
      },
      {
        key: "merch_handpicked",
        label: "Selects product IDs",
        rows: 3,
        helper:
          'JSON array for /handpicked and the home Selects strip. Empty → HANDPICKED badge fallback.',
      },
    ],
  },
  {
    id: "policies",
    title: "Policies",
    blurb:
      "Legal pages under /policies/[slug]. PDP summary is the short strip on product pages. Keep return copy aligned with Settings → return window days.",
    fields: [
      {
        key: "policy_pdp_summary",
        label: "PDP trust line",
        rows: 2,
        helper:
          "Short checkout trust line on product pages (e.g. Secure checkout). Dispatch, delivery PIN, and returns are shown as separate rows in the UI.",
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
                <a
                  href="/settings"
                  className="font-medium text-terracotta hover:underline"
                >
                  Settings
                </a>
                .
              </p>
            ) : null}
            {section.id === "announcement" ? (
              <p className="text-sm text-ink-soft">
                Change the announcement bar in{" "}
                <a
                  href="/settings"
                  className="font-medium text-terracotta hover:underline"
                >
                  Settings
                </a>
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
