"use client";

import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  DataPanel,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import Link from "next/link";
import {
  DEFAULT_ABOUT_SECTIONS,
  parseAboutSections,
  type AboutSection,
} from "@/lib/about-sections";

const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000";

const PAGES: {
  key: string;
  label: string;
  group: "Copy" | "Policies";
  preview?: string;
  helper?: string;
}[] = [
  {
    key: "home_hero_title",
    label: "Footer tagline",
    group: "Copy",
    helper: "Short line under the logo in the storefront footer.",
  },
  {
    key: "home_hero_body",
    label: "Footer body",
    group: "Copy",
    helper: "Supporting sentence under the footer tagline.",
  },
  {
    key: "collections_intro",
    label: "Collections intro",
    group: "Copy",
    preview: `${STOREFRONT_URL}/collections`,
    helper: "Lede under the Collections heading.",
  },
  {
    key: "policy_pdp_summary",
    label: "PDP trust line",
    group: "Policies",
    helper: "Short checkout trust line on product pages. Do not name vendors.",
  },
  {
    key: "policy_returns",
    label: "Returns",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/returns`,
    helper:
      "One draft for all markets. Windows and pickup vs self-ship come from Markets. Tokens: {{return_window}} {{ship_back}} {{reverse_how}} {{support_email}}",
  },
  {
    key: "policy_refunds",
    label: "Refunds",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/refunds`,
    helper:
      "Say original payment method — not the gateway. Token: {{support_email}}",
  },
  {
    key: "policy_shipping",
    label: "Shipping",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/shipping`,
    helper:
      "Free-ship threshold follows the shopper’s market. Token: {{free_shipping}}. Do not name the courier.",
  },
  {
    key: "policy_privacy",
    label: "Privacy",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/privacy`,
    helper:
      "Describe what you collect and why. Do not name Cognito, AWS, or the ESP. Token: {{support_email}}",
  },
  {
    key: "policy_terms",
    label: "Terms of use",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/terms`,
    helper:
      "Seller and tender types fill from Taxes + checkout. Tokens: {{payments}} {{seller}} {{legal_entity}} {{gstin}}",
  },
  {
    key: "policy_grievance",
    label: "Grievance redressal",
    group: "Policies",
    preview: `${STOREFRONT_URL}/policies/grievance`,
    helper:
      "Process copy only. Officer name and email publish from Settings → Policies. Token: {{support_email}}",
  },
];

export default function SettingsContentPage() {
  const toast = useToast();
  const [map, setMap] = useState<Record<string, string>>({});
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [selected, setSelected] = useState(PAGES[0].key);
  const [about, setAbout] = useState<AboutSection[]>(DEFAULT_ABOUT_SECTIONS);
  const [aboutBaseline, setAboutBaseline] = useState<AboutSection[]>(
    DEFAULT_ABOUT_SECTIONS,
  );
  const [aboutPending, setAboutPending] = useState(false);

  useEffect(() => {
    consoleApi
      .listContent()
      .then((rows) => {
        const next: Record<string, string> = {};
        for (const r of rows) next[r.key] = r.value;
        setMap(next);
        setBaseline(next);
        const parsed = parseAboutSections(next.about_sections);
        setAbout(parsed);
        setAboutBaseline(parsed.map((s) => ({ ...s })));
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = PAGES.find((p) => p.key === selected) ?? PAGES[0];
  const draft = map[current.key] || "";
  const saved = baseline[current.key] || "";
  const dirty = draft !== saved;
  const filled = PAGES.filter((p) => (map[p.key] || "").trim()).length;
  const aboutDirty = JSON.stringify(about) !== JSON.stringify(aboutBaseline);

  const wordCount = useMemo(() => {
    const t = draft.trim();
    return t ? t.split(/\s+/).length : 0;
  }, [draft]);

  async function saveCurrent() {
    setPending(current.key);
    try {
      await consoleApi.upsertContent(current.key, draft);
      setBaseline((b) => ({ ...b, [current.key]: draft }));
      toast.success(`${current.label} saved`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function saveAbout() {
    const payload = about
      .map((s) => ({
        title: s.title.trim(),
        body: s.body.trim(),
        image: s.image.trim(),
      }))
      .filter((s) => s.title && s.body && s.image);
    setAboutPending(true);
    try {
      await consoleApi.upsertContent("about_sections", JSON.stringify(payload));
      setAboutBaseline(payload.map((s) => ({ ...s })));
      setMap((m) => ({ ...m, about_sections: JSON.stringify(payload) }));
      toast.success("About sections saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAboutPending(false);
    }
  }

  if (loading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading content…" />
      </RequireRole>
    );
  }

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Content"
        description="Footer copy, collections intro, and legal pages. Policy numbers follow each market. Homepage magazine is Collections."
        actions={
          <Link href={ROUTES.settingsPolicies}>
            <Button size="sm" variant="secondary">
              Grievance officer
            </Button>
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Pages" value={String(PAGES.length)} />
        <StatTile
          label="Filled"
          value={`${filled}/${PAGES.length}`}
          tone={filled === PAGES.length ? "success" : "warning"}
        />
        <StatTile
          label="Selected"
          value={`${wordCount} words`}
          hint={dirty ? "Unsaved" : "Saved"}
        />
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,16rem)_1fr]">
        <DataPanel title="Store copy">
          {PAGES.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No pages" />
            </div>
          ) : (
            <table className="console-table">
              <thead>
                <tr>
                  <th>Page</th>
                  <th className="!text-right">Chars</th>
                </tr>
              </thead>
              <tbody>
                {PAGES.map((p) => {
                  const chars = (map[p.key] || "").trim().length;
                  const active = p.key === selected;
                  return (
                    <tr
                      key={p.key}
                      className={`cursor-pointer ${active ? "bg-[var(--accent-soft)]" : ""}`}
                      onClick={() => setSelected(p.key)}
                    >
                      <td>
                        <p className="font-medium text-ink">{p.label}</p>
                        <p className="text-[11px] text-muted">{p.group}</p>
                        <SoftBadge tone={chars ? "olive" : "gold"}>
                          {chars ? "Drafted" : "Empty"}
                        </SoftBadge>
                      </td>
                      <td className="text-right tabular-nums text-muted">
                        {chars || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </DataPanel>

        <Panel>
          <PanelHeader
            title={current.label}
            description={current.helper || "Published on the matching storefront policy URL."}
            actions={
              <>
                {current.preview ? (
                  <a
                    href={current.preview}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button size="sm" variant="ghost">
                      Preview
                    </Button>
                  </a>
                ) : null}
                <Button
                  size="sm"
                  loading={pending === current.key}
                  disabled={!dirty}
                  onClick={() => void saveCurrent()}
                >
                  Save page
                </Button>
              </>
            }
          />
          <label className="block">
            <FieldLabel>Copy</FieldLabel>
            <textarea
              className="field field-textarea mt-1 min-h-[22rem]"
              value={draft}
              onChange={(e) =>
                setMap((m) => ({ ...m, [current.key]: e.target.value }))
              }
            />
          </label>
        </Panel>
      </div>

      <Panel className="mt-4">
        <PanelHeader
          title="About sections"
          description="Story blocks on /about. Images: /editorial/… or a YYEKAH media CDN URL. Intro paragraph is Settings → General."
          actions={
            <Button
              size="sm"
              loading={aboutPending}
              disabled={!aboutDirty}
              onClick={() => void saveAbout()}
            >
              Save sections
            </Button>
          }
        />
        <div className="space-y-4">
          {about.map((section, i) => (
            <div
              key={i}
              className="grid gap-2 border-t border-ink/10 pt-4 first:border-t-0 first:pt-0"
            >
              <div className="flex items-center justify-between gap-2">
                <FieldLabel>Section {i + 1}</FieldLabel>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setAbout(about.filter((_, idx) => idx !== i))}
                >
                  Remove
                </Button>
              </div>
              <input
                className="field"
                placeholder="Title"
                value={section.title}
                onChange={(e) =>
                  setAbout(
                    about.map((s, idx) =>
                      idx === i ? { ...s, title: e.target.value } : s,
                    ),
                  )
                }
              />
              <input
                className="field"
                placeholder="Image path or CDN URL"
                value={section.image}
                onChange={(e) =>
                  setAbout(
                    about.map((s, idx) =>
                      idx === i ? { ...s, image: e.target.value } : s,
                    ),
                  )
                }
              />
              <textarea
                className="field field-textarea"
                rows={3}
                placeholder="Body"
                value={section.body}
                onChange={(e) =>
                  setAbout(
                    about.map((s, idx) =>
                      idx === i ? { ...s, body: e.target.value } : s,
                    ),
                  )
                }
              />
            </div>
          ))}
          {about.length < 12 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setAbout([
                  ...about,
                  { title: "", body: "", image: "/editorial/hero-lookbook.png" },
                ])
              }
            >
              Add section
            </Button>
          ) : null}
        </div>
      </Panel>
    </RequireRole>
  );
}
