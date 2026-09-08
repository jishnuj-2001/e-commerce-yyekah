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

const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL || "http://localhost:3000";

const POLICIES: {
  key: string;
  label: string;
  preview?: string;
  helper?: string;
}[] = [
  {
    key: "policy_pdp_summary",
    label: "PDP trust line",
    helper: "Short checkout trust line on product pages.",
  },
  {
    key: "policy_returns",
    label: "Returns",
    preview: `${STOREFRONT_URL}/policies/returns`,
  },
  {
    key: "policy_refunds",
    label: "Refunds",
    preview: `${STOREFRONT_URL}/policies/refunds`,
  },
  {
    key: "policy_shipping",
    label: "Shipping",
    preview: `${STOREFRONT_URL}/policies/shipping`,
  },
  {
    key: "policy_privacy",
    label: "Privacy",
    preview: `${STOREFRONT_URL}/policies/privacy`,
  },
  {
    key: "policy_terms",
    label: "Terms of use",
    preview: `${STOREFRONT_URL}/policies/terms`,
  },
  {
    key: "policy_grievance",
    label: "Grievance redressal",
    preview: `${STOREFRONT_URL}/policies/grievance`,
  },
];

export default function SettingsContentPage() {
  const toast = useToast();
  const [map, setMap] = useState<Record<string, string>>({});
  const [baseline, setBaseline] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [selected, setSelected] = useState(POLICIES[0].key);

  useEffect(() => {
    consoleApi
      .listContent()
      .then((rows) => {
        const next: Record<string, string> = {};
        for (const r of rows) next[r.key] = r.value;
        setMap(next);
        setBaseline(next);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = POLICIES.find((p) => p.key === selected) ?? POLICIES[0];
  const draft = map[current.key] || "";
  const saved = baseline[current.key] || "";
  const dirty = draft !== saved;
  const filled = POLICIES.filter((p) => (map[p.key] || "").trim()).length;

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
        description="Legal copy for /policies/*. Homepage hero is Collections; about intro is General."
        actions={
          <Link href={ROUTES.settingsPolicies}>
            <Button size="sm" variant="secondary">
              Grievance officer
            </Button>
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile label="Pages" value={String(POLICIES.length)} />
        <StatTile
          label="Filled"
          value={`${filled}/${POLICIES.length}`}
          tone={filled === POLICIES.length ? "success" : "warning"}
        />
        <StatTile
          label="Selected"
          value={`${wordCount} words`}
          hint={dirty ? "Unsaved" : "Saved"}
        />
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,16rem)_1fr]">
        <DataPanel title="Policy pages">
          {POLICIES.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No policy pages" />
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
                {POLICIES.map((p) => {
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
    </RequireRole>
  );
}
