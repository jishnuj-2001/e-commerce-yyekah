"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SettingsSaveBar } from "@/components/ui/settings-save-bar";
import { SettingsSectionHeader } from "@/components/ui/settings-section-header";
import { SettingsSectionSkeleton } from "@/components/ui/settings-section-skeleton";
import {
  FieldLabel,
  Panel,
  PanelHeader,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";

const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000";

type FieldDef = {
  key: string;
  label: string;
  rows?: number;
  helper?: string;
};

const CONTENT_SECTIONS: {
  id: string;
  title: string;
  blurb: string;
  fields: FieldDef[];
}[] = [
  {
    id: "policies",
    title: "Policy pages",
    blurb:
      "Legal copy for /policies/*. Homepage hero uses Collections; about intro uses Settings → General.",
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

const POLICY_PREVIEW: Record<string, string> = {
  policy_returns: `${STOREFRONT_URL}/policies/returns`,
  policy_refunds: `${STOREFRONT_URL}/policies/refunds`,
  policy_shipping: `${STOREFRONT_URL}/policies/shipping`,
  policy_privacy: `${STOREFRONT_URL}/policies/privacy`,
  policy_terms: `${STOREFRONT_URL}/policies/terms`,
  policy_grievance: `${STOREFRONT_URL}/policies/grievance`,
};

const ALL_KEYS = CONTENT_SECTIONS.flatMap((s) => s.fields.map((f) => f.key));

const INITIAL_EMPTY = Object.fromEntries(ALL_KEYS.map((k) => [k, ""])) as Record<
  string,
  string
>;

function ContentSubNav({
  active,
  onChange,
}: {
  active: string;
  onChange: (id: string) => void;
}) {
  if (CONTENT_SECTIONS.length <= 1) return null;
  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {CONTENT_SECTIONS.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => onChange(s.id)}
          className={`rounded-full border px-3 py-1 text-[12px] transition ${
            active === s.id
              ? "border-ink bg-ink text-white"
              : "border-line text-muted hover:border-ink/30 hover:text-ink"
          }`}
        >
          {s.title}
        </button>
      ))}
    </div>
  );
}

export function SettingsContentPanel() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const sectionParam = searchParams.get("section");
  const bootSection =
    sectionParam && CONTENT_SECTIONS.some((s) => s.id === sectionParam)
      ? sectionParam
      : CONTENT_SECTIONS[0].id;

  const [map, setMap] = useState<Record<string, string>>(INITIAL_EMPTY);
  const [baseline, setBaseline] = useState<Record<string, string>>(INITIAL_EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sectionId, setSectionId] = useState(bootSection);

  useEffect(() => {
    if (
      sectionParam &&
      CONTENT_SECTIONS.some((s) => s.id === sectionParam) &&
      sectionParam !== sectionId
    ) {
      setSectionId(sectionParam);
    }
  }, [sectionParam, sectionId]);

  useEffect(() => {
    consoleApi
      .listContent()
      .then((rows) => {
        const m: Record<string, string> = {};
        for (const r of rows) m[r.key] = r.value;
        setMap(m);
        setBaseline(m);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setBusy(true);
    try {
      const entries = ALL_KEYS.map((key) => ({
        key,
        value: map[key] || "",
      }));
      await consoleApi.bulkUpsertContent(entries);
      setBaseline(map);
      toast.success("Content saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const section =
    CONTENT_SECTIONS.find((s) => s.id === sectionId) ?? CONTENT_SECTIONS[0];

  if (loading) {
    return <SettingsSectionSkeleton variant="table" rows={4} />;
  }

  const dirty = JSON.stringify(map) !== JSON.stringify(baseline);

  return (
    <div className="max-w-3xl space-y-3">
      <SettingsSectionHeader section="content" />
      <Panel className="border-dashed">
        <PanelHeader
          title="Where to edit storefront copy"
          description="Homepage Latest uses the featured collection. About intro uses Settings → General → About body."
        />
        <div className="flex flex-wrap gap-2 text-[13px]">
          <Link
            href="/collections"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Collections
          </Link>
          <span className="text-muted">·</span>
          <Link
            href="/settings/general"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Settings → General
          </Link>
          <span className="text-muted">·</span>
          <Link
            href="/settings/policies"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Settings → Policies
          </Link>
        </div>
      </Panel>

      <ContentSubNav active={sectionId} onChange={setSectionId} />
      <Panel>
        <PanelHeader title={section.title} description={section.blurb} />
        <div className="space-y-4">
          {section.id === "policies" ? (
            <p className="rounded-md border border-line bg-[var(--paper-deep)]/60 px-3 py-2 text-sm text-ink-soft">
              Return windows are configured per market in{" "}
              <Link
                href="/markets"
                className="font-medium text-[var(--accent)] hover:underline"
              >
                Markets
              </Link>
              . Grievance officer contact appears in the storefront footer from{" "}
              <Link
                href="/settings/policies"
                className="font-medium text-[var(--accent)] hover:underline"
              >
                Settings → Policies
              </Link>
              .
            </p>
          ) : null}
          {section.fields.map(({ key, label, rows, helper }) => (
            <label key={key} className="block">
              <div className="mb-1 flex items-center justify-between gap-2">
                <FieldLabel>{label}</FieldLabel>
                {POLICY_PREVIEW[key] ? (
                  <a
                    href={POLICY_PREVIEW[key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Preview ↗
                  </a>
                ) : null}
              </div>
              <textarea
                rows={rows ?? 2}
                value={map[key] || ""}
                onChange={(e) => setMap({ ...map, [key]: e.target.value })}
                className="field field-textarea"
              />
              {helper ? (
                <p className="mt-1 text-[11px] text-muted">{helper}</p>
              ) : null}
            </label>
          ))}
        </div>
      </Panel>
      <SettingsSaveBar
        dirty={dirty}
        busy={busy}
        onSave={() => void save()}
      />
    </div>
  );
}
