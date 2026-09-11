"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { consoleApi, type ApiCollection, type CollectionStatus } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import {
  buildDefaultSections,
  DEFAULT_LOOK,
} from "@/lib/collection-editor-utils";
import {
  TEMPLATE_LIST,
  type CollectionTemplateId,
} from "@/lib/collection-templates";
import { ListSelect } from "@/components/list-controls";

function slugify(title: string) {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

function statusTone(s: CollectionStatus) {
  if (s === "LIVE") return "olive" as const;
  if (s === "ARCHIVED") return "terracotta" as const;
  if (s === "SCHEDULED") return "gold" as const;
  return "neutral" as const;
}

function CollectionsHub() {
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ApiCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [periodCode, setPeriodCode] = useState("");
  const [templateId, setTemplateId] =
    useState<CollectionTemplateId>("default");

  async function load() {
    setLoading(true);
    try {
      setRows(await consoleApi.listCollections());
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createDraft() {
    const t = title.trim();
    if (!t) {
      toast.error("Title is required");
      return;
    }
    const s = (slug.trim() || slugify(t)).toLowerCase();
    if (!s) {
      toast.error("Slug is required");
      return;
    }
    setPending("create");
    try {
      const season = periodCode.trim().toUpperCase();
      const sectionsJson = buildDefaultSections(templateId, {
        title: t,
        periodCode: season,
      });
      const row = await consoleApi.createCollection({
        title: t,
        slug: s,
        status: "DRAFT",
        periodCode: season || null,
        sectionsJson,
        lookJson: {
          ...DEFAULT_LOOK,
          templateId,
          ctaLabel: "Shop the collection",
        },
      });
      toast.success("Draft created");
      setTitle("");
      setSlug("");
      setPeriodCode("");
      setTemplateId("default");
      window.open(
        ROUTES.collectionEditor(row.id),
        "_blank",
        "noopener,noreferrer",
      );
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function toggleFeatured(c: ApiCollection) {
    const liveHome = rows.find(
      (r) => r.status === "LIVE" && r.featuredOnHome && r.id !== c.id,
    );
    if (c.status === "LIVE" && c.featuredOnHome) {
      const ok = await confirm({
        title: "Remove from home?",
        description: liveHome
          ? `Home will show the latest live edition instead of “${c.title}”.`
          : rows.some((r) => r.status === "LIVE" && r.id !== c.id)
            ? `Home will fall back to the latest live edition instead of “${c.title}”.`
            : `“${c.title}” is the live home magazine. Removing it from home leaves the empty “next collection is being prepared” state if no other live edition exists.`,
        confirmLabel: "Remove from home",
        tone: "danger",
      });
      if (!ok) return;
    } else if (c.status !== "LIVE" && !c.featuredOnHome && liveHome) {
      const ok = await confirm({
        title: "Replace home when live?",
        description: `When this edition goes live it will replace “${liveHome.title}” on home.`,
        confirmLabel: "Will replace on home",
      });
      if (!ok) return;
    }
    setPending(`feature:${c.id}`);
    try {
      await consoleApi.updateCollection(c.id, {
        featuredOnHome: !c.featuredOnHome,
      });
      const nextOn = !c.featuredOnHome;
      toast.success(
        !nextOn
          ? "Removed from home"
          : c.status === "LIVE"
            ? "On home"
            : liveHome
              ? `Will replace “${liveHome.title}” on home when live`
              : "Will be on home when live",
      );
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function archive(c: ApiCollection) {
    const ok = await confirm({
      title: "Archive collection?",
      description: `“${c.title}” will leave the live storefront index.`,
      confirmLabel: "Archive",
      tone: "danger",
    });
    if (!ok) return;
    setPending(`archive:${c.id}`);
    try {
      await consoleApi.updateCollection(c.id, { status: "ARCHIVED" });
      toast.success("Archived");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function remove(c: ApiCollection) {
    const ok = await confirm({
      title: "Delete collection?",
      description: `Permanently delete “${c.title}”?`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setPending(`delete:${c.id}`);
    try {
      await consoleApi.deleteCollection(c.id);
      toast.success("Deleted");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  return (
    <RequireRole permission="catalog">
      <div className="space-y-6">
        <PageHeader
          title="Collections"
          description="Seasonal magazine collections. Create with a template, then configure sections and preview in a new tab."
        />

        <Panel flush>
          <div className="border-b border-line px-4 py-4 sm:px-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
              New seasonal collection
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="min-w-[12rem] flex-1">
                <FieldLabel>Name</FieldLabel>
                <input
                  className="field mt-1.5"
                  value={title}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTitle(v);
                    setSlug((prev) =>
                      !prev || prev === slugify(title) ? slugify(v) : prev,
                    );
                  }}
                  placeholder="Home · Monsoon"
                />
              </div>
              <div className="min-w-[7rem] w-28">
                <FieldLabel>Season</FieldLabel>
                <input
                  className="field mt-1.5 font-mono uppercase"
                  value={periodCode}
                  onChange={(e) => setPeriodCode(e.target.value.toUpperCase())}
                  placeholder="AW26"
                />
              </div>
              <div className="min-w-[10rem] flex-1">
                <FieldLabel>Handle / slug</FieldLabel>
                <input
                  className="field mt-1.5"
                  value={slug}
                  onChange={(e) => setSlug(slugify(e.target.value))}
                  placeholder="aw26-home"
                />
              </div>
              <div className="min-w-[10rem]">
                <FieldLabel>Template</FieldLabel>
                <ListSelect
                  className="mt-1.5 w-full"
                  value={templateId}
                  onChange={(id) =>
                    setTemplateId(id as CollectionTemplateId)
                  }
                  options={TEMPLATE_LIST.map((t) => ({
                    value: t.id,
                    label: t.name,
                  }))}
                />
              </div>
              <Button loading={pending === "create"} onClick={() => void createDraft()}>
                Create draft
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted">
              Creates with template defaults (hero, looks, overview, frames,
              shop, other collections). Edit in a new tab.
            </p>
          </div>

          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} cols={5} />
            </div>
          ) : rows.length === 0 ? (
            <p className="p-6 text-sm text-muted">No collections yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="console-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Season</th>
                    <th>Status</th>
                    <th>Home</th>
                    <th>Schedule</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const liveHome = rows.find(
                      (r) => r.status === "LIVE" && r.featuredOnHome,
                    );
                    const onHome =
                      c.status === "LIVE" && c.featuredOnHome;
                    return (
                    <tr key={c.id}>
                      <td>
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{c.title}</p>
                          <p className="text-[11px] text-muted">/{c.slug}</p>
                        </div>
                      </td>
                      <td className="font-mono text-[12px] text-muted">
                        {c.periodCode || "—"}
                      </td>
                      <td>
                        <SoftBadge tone={statusTone(c.status)}>
                          {c.status}
                        </SoftBadge>
                        {c.draftJson ? (
                          <span className="ml-2 text-[11px] text-amber-800">
                            Unpublished edits
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {onHome ? (
                          <SoftBadge tone="olive">On home</SoftBadge>
                        ) : c.featuredOnHome ? (
                          <span className="text-[11px] leading-snug text-muted">
                            Will replace
                            {liveHome && liveHome.id !== c.id
                              ? ` “${liveHome.title}”`
                              : " current"}{" "}
                            on home when live
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted">—</span>
                        )}
                      </td>
                      <td className="text-[12px] text-muted">
                        {c.publishAt
                          ? new Date(c.publishAt).toLocaleString("en-IN", {
                              timeZone: "Asia/Kolkata",
                            })
                          : "—"}
                      </td>
                      <td>
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            size="sm"
                            onClick={() =>
                              window.open(
                                ROUTES.collectionEditor(c.id),
                                "_blank",
                                "noopener,noreferrer",
                              )
                            }
                          >
                            Edit page
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={pending === `feature:${c.id}`}
                            onClick={() => void toggleFeatured(c)}
                          >
                            {c.status === "LIVE" && c.featuredOnHome
                              ? "Unfeature"
                              : c.featuredOnHome
                                ? "Clear home intent"
                                : "Feature"}
                          </Button>
                          {c.status !== "ARCHIVED" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={pending === `archive:${c.id}`}
                              onClick={() => void archive(c)}
                            >
                              Archive
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-[var(--danger)]"
                            loading={pending === `delete:${c.id}`}
                            onClick={() => void remove(c)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}

function CollectionsPageRouter() {
  const tab = useSearchParams().get("tab");
  const router = useRouter();
  useEffect(() => {
    if (tab === "models") router.replace("/models");
  }, [tab, router]);
  if (tab === "models") return <TableSkeleton rows={6} />;
  return <CollectionsHub />;
}

export default function CollectionsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <CollectionsPageRouter />
    </Suspense>
  );
}
