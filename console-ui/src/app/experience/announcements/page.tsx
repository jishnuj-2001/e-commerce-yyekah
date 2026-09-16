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
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";

type Row = Awaited<
  ReturnType<typeof consoleApi.listStorefrontAnnouncements>
>[number];

type PreviewLine = {
  text: string;
  href: string;
  kind: string;
  auto: boolean;
};

type AutoLine = {
  kind: string;
  text: string;
  href: string;
  scope?: "pieces" | "collections" | "whole_shop" | "invited";
  signedInOnly?: boolean;
};

const AUTO_KIND_LABEL: Record<string, string> = {
  DELIVERY: "Delivery",
  EDITION: "Featured collection",
  OFFER: "Offer",
};

const AUTO_SCOPE_LABEL: Record<NonNullable<AutoLine["scope"]>, string> = {
  pieces: "Pieces",
  collections: "Collections",
  whole_shop: "Whole shop",
  invited: "Invited",
};

export default function ExperienceAnnouncementsPage() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [preview, setPreview] = useState<PreviewLine[]>([]);
  const [autoLines, setAutoLines] = useState<AutoLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [form, setForm] = useState({
    text: "",
    link: "",
    priority: "0",
  });

  async function reload() {
    const [list, prev] = await Promise.all([
      consoleApi.listStorefrontAnnouncements(),
      consoleApi.previewStorefrontBar(),
    ]);
    setRows(list);
    setPreview(prev.lines);
    setAutoLines(prev.auto ?? []);
  }

  useEffect(() => {
    setLoading(true);
    reload()
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createMessage() {
    if (!form.text.trim()) {
      toast.error("Message text is required");
      return;
    }
    setPending("create");
    try {
      await consoleApi.createStorefrontAnnouncement({
        text: form.text.trim(),
        link: form.link.trim() || null,
        priority: Number(form.priority) || 0,
        active: true,
      });
      setForm({ text: "", link: "", priority: "0" });
      await reload();
      toast.success("Announcement added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function toggleActive(row: Row) {
    setPending(`toggle:${row.id}`);
    try {
      await consoleApi.updateStorefrontAnnouncement(row.id, {
        active: !row.active,
      });
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  async function remove(id: string) {
    setPending(`delete:${id}`);
    try {
      await consoleApi.deleteStorefrontAnnouncement(id);
      await reload();
      toast.success("Removed");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  return (
    <RequireRole permission="announcements">
      <PageHeader
        eyebrow="Experience"
        title="Storefront announcements"
        description="Top-bar ticker on the store — custom lines plus auto collection and offer copy. This is not email. Email blasts live under Campaigns."
        actions={
          <>
            <Link href="/experience/offers">
              <Button size="sm" variant="ghost">
                Offers
              </Button>
            </Link>
            <Link href="/experience/campaigns">
              <Button size="sm" variant="ghost">
                Email campaigns
              </Button>
            </Link>
          </>
        }
      />

      <Panel className="mb-4 min-w-0">
        <PanelHeader
          title="Auto lines"
          description="Derived from delivery, the featured collection, and every live auto offer. Signed-in-only offers stay off the public ticker."
        />
        {loading ? (
          <TableSkeleton rows={3} />
        ) : autoLines.length === 0 ? (
          <p className="text-sm text-muted">No auto lines right now.</p>
        ) : (
          <div className="space-y-3">
            {autoLines.map((line, i) => (
              <div
                key={`${line.kind}-${line.href}-${i}`}
                className="flex items-start justify-between gap-3 border-b border-line pb-3 last:border-0"
              >
                <div className="min-w-0">
                  <p className="text-sm text-ink">{line.text}</p>
                  <p className="mt-0.5 break-all text-xs text-muted">
                    {line.href}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <SoftBadge>
                      {AUTO_KIND_LABEL[line.kind] || line.kind}
                    </SoftBadge>
                    {line.scope ? (
                      <SoftBadge>{AUTO_SCOPE_LABEL[line.scope]}</SoftBadge>
                    ) : null}
                    <SoftBadge tone="olive">Auto</SoftBadge>
                    {line.signedInOnly ? (
                      <SoftBadge tone="terracotta">Signed-in only</SoftBadge>
                    ) : null}
                  </div>
                </div>
                {line.kind === "OFFER" ? (
                  <Link href="/experience/offers" className="shrink-0">
                    <Button size="sm" variant="ghost">
                      Offers
                    </Button>
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel className="min-w-0">
          <PanelHeader
            title="Custom messages"
            description="Staff-authored lines shown in the storefront announcement bar."
          />
          {loading ? (
            <TableSkeleton rows={3} />
          ) : (
            <div className="space-y-3">
              {rows.length === 0 ? (
                <p className="text-sm text-muted">No custom messages yet.</p>
              ) : (
                rows.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-start justify-between gap-3 border-b border-line pb-3 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-ink">{row.text}</p>
                      {row.link ? (
                        <p className="mt-0.5 break-all text-xs text-muted">{row.link}</p>
                      ) : null}
                      <div className="mt-2">
                        <SoftBadge tone={row.active ? "olive" : undefined}>
                          {row.active ? "Active" : "Off"}
                        </SoftBadge>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={pending === `toggle:${row.id}`}
                        onClick={() => void toggleActive(row)}
                      >
                        {row.active ? "Disable" : "Enable"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={pending === `delete:${row.id}`}
                        onClick={() => void remove(row.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Add message" />
          <label className="block">
            <FieldLabel>Text</FieldLabel>
            <input
              className="field mt-1"
              value={form.text}
              onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
            />
          </label>
          <label className="mt-3 block">
            <FieldLabel>Link (optional)</FieldLabel>
            <input
              className="field mt-1"
              placeholder="/shop"
              value={form.link}
              onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
            />
          </label>
          <label className="mt-3 block">
            <FieldLabel>Priority</FieldLabel>
            <input
              className="field mt-1 w-24"
              type="number"
              value={form.priority}
              onChange={(e) =>
                setForm((f) => ({ ...f, priority: e.target.value }))
              }
            />
          </label>
          <Button
            className="mt-4"
            size="sm"
            loading={pending === "create"}
            onClick={() => void createMessage()}
          >
            Add message
          </Button>
        </Panel>
      </div>

      <Panel className="mt-4 min-w-0">
        <PanelHeader
          title="Storefront preview"
          description="Rotation order on the live site for an anonymous shopper in the primary market."
        />
        {loading ? (
          <TableSkeleton rows={2} />
        ) : preview.length === 0 ? (
          <p className="text-sm text-muted">No lines to show.</p>
        ) : (
          <ul className="space-y-2">
            {preview.map((line, i) => (
              <li
                key={`${line.text}-${i}`}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 break-words text-ink">{line.text}</span>
                <SoftBadge tone={line.auto ? undefined : "olive"}>
                  {line.auto ? "Auto" : "Custom"}
                </SoftBadge>
              </li>
            ))}
          </ul>
        )}
        <Link href="/experience/campaigns" className="mt-4 inline-block">
          <Button variant="secondary" size="sm">
            Email campaigns →
          </Button>
        </Link>
      </Panel>
    </RequireRole>
  );
}
