"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  FieldLabel,
  Panel,
  PanelHeader,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { ListSearch, ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import { usePollingResource } from "@/hooks/use-polling-resource";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

type Campaign = Awaited<
  ReturnType<typeof consoleApi.listAnnouncementCampaigns>
>[number];

type Detail = Awaited<
  ReturnType<typeof consoleApi.getAnnouncementCampaign>
>;

type ComposeType = "COUPON" | "COLLECTION" | "OTHER";

export function CampaignsPanel() {
  const toast = useToast();
  const [selectedTo, setSelectedTo] = useState<string[]>([]);
  const [type, setType] = useState<ComposeType>("COUPON");
  const [couponId, setCouponId] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [coupons, setCoupons] = useState<
    { id: string; code: string; label: string | null; appliesTo?: string }[]
  >([]);
  const [collections, setCollections] = useState<
    { id: string; title: string; periodCode: string | null }[]
  >([]);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [list, setList] = useState<Campaign[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyQ, setHistoryQ] = useState("");
  const [historySort, setHistorySort] = useState("recent");
  const [audience, setAudience] = useState<{
    customers: number;
    optedIn: number;
    optedInWithEmail: number;
    optedInNoEmail: number;
    optedOut: number;
      override: boolean;
      audienceLabel?: string;
      eligible: { userId: string; email: string }[];
      skipped: { email: string; reason: string }[];
    } | null>(null);

  useEffect(() => {
    const to = new URLSearchParams(window.location.search).get("to") || "";
    setSelectedTo(
      to
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }, []);

  const loadList = useCallback(async () => {
    const rows = await consoleApi.listAnnouncementCampaigns();
    setList(rows);
  }, []);

  const loadAudience = useCallback(
    async (emails?: string[], nextCouponId?: string) => {
      const a = await consoleApi.getAnnouncementAudience(
        emails?.length ? emails : undefined,
        type === "COUPON" ? nextCouponId || couponId || undefined : undefined,
      );
      setAudience(a);
    },
    [type, couponId],
  );

  useEffect(() => {
    Promise.all([
      loadList(),
      loadAudience(selectedTo.length ? selectedTo : undefined).catch(() => null),
      consoleApi.listCoupons().catch(() => []),
      consoleApi.listCollections().catch(() => []),
    ])
      .then(([, , c, cols]) => {
        const rows = (
          c as {
            id: string;
            code: string;
            label: string | null;
            appliesTo?: string;
            active?: boolean;
          }[]
        )
          .filter((x) => x.active !== false)
          .map((x) => ({
            id: x.id,
            code: x.code,
            label: x.label,
            appliesTo: x.appliesTo,
          }));
        setCoupons(rows);
        if (rows[0]) setCouponId(rows[0].id);
        const live = (cols as { id: string; title: string; periodCode: string | null; status: string }[])
          .filter((x) => x.status === "LIVE")
          .map((x) => ({
            id: x.id,
            title: x.title,
            periodCode: x.periodCode,
          }));
        setCollections(live);
        if (live[0]) setCollectionId(live[0].id);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (loading) return;
    void loadAudience(
      selectedTo.length ? selectedTo : undefined,
      type === "COUPON" ? couponId : undefined,
    ).catch(() => null);
  }, [selectedTo, loadAudience, loading, type, couponId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    void consoleApi
      .getAnnouncementCampaign(selectedId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, toast]);

  const sending =
    Boolean(selectedId) &&
    Boolean(detail) &&
    (detail?.status === "SENDING" || (detail?.pending ?? 0) > 0);

  const pollCampaign = useCallback(async () => {
    if (!selectedId) return;
    try {
      const d = await consoleApi.getAnnouncementCampaign(selectedId);
      setDetail(d);
      if (d.status !== "SENDING" && d.pending <= 0) {
        void loadList();
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [selectedId, loadList, toast]);

  usePollingResource(pollCampaign, {
    intervalMs: 1200,
    enabled: sending,
    pauseWhenHidden: true,
    immediate: false,
  });

  useEffect(() => {
    if (loading) return;
    if (type === "COUPON" && !couponId) return;
    if (type === "COLLECTION" && !collectionId) return;
    let cancelled = false;
    void consoleApi
      .previewAnnouncement({
        type,
        couponId: type === "COUPON" ? couponId : undefined,
        collectionId: type === "COLLECTION" ? collectionId : undefined,
      })
      .then((preview) => {
        if (cancelled) return;
        setSubject(preview.subject);
        setBodyText(preview.bodyText);
        setCtaLabel(preview.ctaLabel ?? "");
        setCtaHref(preview.ctaHref ?? "");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [type, couponId, collectionId, loading]);

  const filteredHistory = useMemo(() => {
    let rows = [...list];
    const needle = historyQ.trim().toLowerCase();
    if (needle) {
      rows = rows.filter(
        (c) =>
          c.subject.toLowerCase().includes(needle) ||
          c.type.toLowerCase().includes(needle) ||
          c.status.toLowerCase().includes(needle),
      );
    }
    if (historySort === "subject") {
      rows.sort((a, b) => a.subject.localeCompare(b.subject));
    } else {
      rows.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    }
    return rows;
  }, [list, historyQ, historySort]);

  async function send() {
    if (!subject.trim() || !bodyText.trim()) {
      toast.error("Subject and body are required");
      return;
    }
    setPending("send");
    try {
      const created = (await consoleApi.sendAnnouncement({
        type,
        subject,
        bodyText,
        couponId: type === "COUPON" ? couponId : null,
        collectionId: type === "COLLECTION" ? collectionId : null,
        saleWindowId: null,
        ctaLabel: ctaLabel.trim() || null,
        ctaHref: ctaHref.trim() || null,
        emails: selectedTo.length ? selectedTo : null,
      })) as Detail;
      setSelectedId(created.id);
      setDetail(created);
      await loadList();
      await loadAudience(selectedTo.length ? selectedTo : undefined).catch(
        () => null,
      );
      toast.success("Campaign sending");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(null);
    }
  }

  const progressPct =
    detail && detail.total > 0
      ? Math.round((detail.sent / detail.total) * 100)
      : 0;

  return (
    <>
      {selectedTo.length > 0 ? (
        <p className="mb-4 rounded-[8px] border border-line bg-[var(--paper-deep)] px-3 py-2 text-[13px] text-ink">
          Sending only to selected customers who are opted in with a verified
          profile email
          {audience
            ? ` — ${audience.eligible.length} eligible, ${audience.skipped.length} skipped`
            : ""}
          .{" "}
          <button
            type="button"
            className="underline decoration-ink/30 underline-offset-2 hover:text-[var(--accent)]"
            onClick={() => {
              setSelectedTo([]);
              const url = new URL(window.location.href);
              url.searchParams.delete("to");
              window.history.replaceState({}, "", url.pathname + url.search);
            }}
          >
            Send to everyone opted in instead
          </button>
          {audience?.skipped.length ? (
            <span className="mt-1 block text-xs text-muted">
              Skipped:{" "}
              {audience.skipped
                .slice(0, 6)
                .map((s) => `${s.email} (${s.reason})`)
                .join(" · ")}
              {audience.skipped.length > 6
                ? ` +${audience.skipped.length - 6} more`
                : ""}
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="console-split console-split--compose-wide min-w-0">
        <div className="min-w-0 space-y-4">
          <Panel>
            <PanelHeader
              title="Compose"
              description="Offer, live collection, or custom mail to opted-in shoppers. Transport is Brevo transactional — not a newsletter list."
            />
            <label className="mb-3 block">
              <FieldLabel>Type</FieldLabel>
              <ListSelect
                className="w-full"
                value={type}
                onChange={(v) => setType(v as ComposeType)}
                options={[
                  { value: "COUPON", label: "Offer" },
                  { value: "COLLECTION", label: "Live collection" },
                  { value: "OTHER", label: "Custom" },
                ]}
              />
            </label>
            {type === "COUPON" ? (
              <label className="mb-3 block">
                <FieldLabel>Offer</FieldLabel>
                <ListSelect
                  className="w-full"
                  searchable
                  value={couponId}
                  onChange={setCouponId}
                  options={coupons.map((c) => ({
                    value: c.id,
                    label: c.code,
                    detail: [c.label, c.appliesTo].filter(Boolean).join(" · ") || undefined,
                  }))}
                  placeholder="Select offer"
                />
              </label>
            ) : null}
            {type === "COLLECTION" ? (
              <label className="mb-3 block">
                <FieldLabel>Collection</FieldLabel>
                <ListSelect
                  className="w-full"
                  searchable
                  value={collectionId}
                  onChange={setCollectionId}
                  options={collections.map((c) => ({
                    value: c.id,
                    label: c.title,
                    detail: c.periodCode || undefined,
                  }))}
                  placeholder="Select collection"
                />
              </label>
            ) : null}
            <label className="mb-3 block">
              <FieldLabel>Subject</FieldLabel>
              <input
                className="field"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>
            <label className="mb-3 block">
              <FieldLabel>Body</FieldLabel>
              <textarea
                className="field field-textarea min-h-[8rem]"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
              />
            </label>
            <label className="mb-3 block">
              <FieldLabel>Button label</FieldLabel>
              <input
                className="field"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Shop the offer"
              />
            </label>
            <label className="mb-3 block">
              <FieldLabel>Button URL</FieldLabel>
              <input
                className="field"
                value={ctaHref}
                onChange={(e) => setCtaHref(e.target.value)}
                placeholder="/shop?offer=…"
              />
              <p className="mt-1 text-[11px] text-muted">
                Optional. Both fields together. Path or https://*.yyekah.com.
              </p>
            </label>
            <div className="mb-3 rounded-[8px] border border-line bg-[var(--paper-deep)] px-3 py-2.5 text-[13px]">
              <p className="font-medium text-ink">
                {audience?.audienceLabel ||
                  (selectedTo.length > 0
                    ? "This send:"
                    : "Opted-in with verified email:")}{" "}
                <span className="tabular-nums text-[var(--accent)]">
                  {audience?.eligible.length ?? audience?.optedInWithEmail ?? "…"}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted">
                {selectedTo.length > 0
                  ? "Eligible selected shoppers (opt-in + verified email)."
                  : coupons.find((c) => c.id === couponId)?.appliesTo ===
                      "CUSTOMERS" && type === "COUPON"
                    ? "Customer-only offer — only those shoppers, if opted in."
                    : "Sends to opted-in shoppers with a verified profile email."}
              </p>
              {audience && audience.eligible.length < 1 ? (
                <p className="mt-2 text-xs text-[var(--accent)]">
                  Nobody qualifies yet — shoppers need verified profile email and
                  offers emails turned on.
                </p>
              ) : null}
            </div>
            <Button
              loading={pending === "send"}
              disabled={
                !subject.trim() ||
                !bodyText.trim() ||
                (audience != null && audience.eligible.length < 1)
              }
              onClick={() => void send()}
            >
              Send announcement
            </Button>
          </Panel>

          <Panel flush className="min-w-0 overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-line bg-[var(--paper-deep)]/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-semibold text-ink">History</h2>
              <div className="flex flex-wrap items-center gap-2">
                <ListSelect
                  label="Sort"
                  value={historySort}
                  onChange={setHistorySort}
                  options={[
                    { value: "recent", label: "Newest first" },
                    { value: "subject", label: "Subject A–Z" },
                  ]}
                />
                <ListSearch
                  value={historyQ}
                  onChange={setHistoryQ}
                  placeholder="Search history…"
                />
              </div>
            </div>
            {loading ? (
              <TableSkeleton rows={4} />
            ) : (
              <div className="console-table-wrap max-h-[min(28rem,50vh)] overflow-auto">
                <table className="console-table min-w-[640px]">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Sent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.map((c) => (
                      <tr
                        key={c.id}
                        className={
                          c.id === selectedId
                            ? "cursor-pointer bg-[var(--paper-deep)]"
                            : "cursor-pointer"
                        }
                        onClick={() => setSelectedId(c.id)}
                      >
                        <td className="whitespace-normal">{c.subject}</td>
                        <td className="text-xs">{c.type}</td>
                        <td>
                          <SoftBadge>{c.status}</SoftBadge>
                        </td>
                        <td className="tabular-nums text-xs">
                          {c.succeeded}/{c.total}
                          {c.failed ? ` · ${c.failed} fail` : ""}
                        </td>
                      </tr>
                    ))}
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="!py-8 text-center text-muted">
                          No campaigns yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <Panel className="min-w-0">
          <PanelHeader title="Progress" description="Live send status + failures." />
          {!detail ? (
            <p className="text-sm text-muted">Select a campaign from history.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-medium">{detail.subject}</p>
              <p className="text-xs text-muted">
                {detail.status} · started {formatDate(detail.createdAt)}
              </p>
              <div className="h-2 overflow-hidden rounded-sm bg-line">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-xs text-muted">
                {detail.sent} sent · {detail.pending} pending
                {detail.failed ? ` · ${detail.failed} failed` : ""}
              </p>
              {detail.failures?.length ? (
                <ul className="max-h-48 space-y-2 overflow-y-auto text-xs text-muted">
                  {detail.failures.map((f, i) => (
                    <li key={`${f.id}-${i}`} className="border-t border-line pt-2">
                      <span className="font-medium text-ink">{f.email}</span>
                      {f.errorMessage ? ` — ${f.errorMessage}` : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
