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
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

type Campaign = Awaited<
  ReturnType<typeof consoleApi.listAnnouncementCampaigns>
>[number];

type Detail = Awaited<
  ReturnType<typeof consoleApi.getAnnouncementCampaign>
>;

export function CampaignsPanel() {
  const toast = useToast();
  const [selectedTo, setSelectedTo] = useState<string[]>([]);
  const [type, setType] = useState<"COUPON" | "OTHER">("OTHER");
  const [couponId, setCouponId] = useState("");
  const [coupons, setCoupons] = useState<
    { id: string; code: string; label: string | null }[]
  >([]);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [busy, setBusy] = useState(false);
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

  const loadAudience = useCallback(async () => {
    const a = await consoleApi.getAnnouncementAudience();
    setAudience(a);
  }, []);

  useEffect(() => {
    Promise.all([
      loadList(),
      loadAudience().catch(() => null),
      consoleApi.listCoupons().catch(() => []),
    ])
      .then(([, , c]) => {
        const rows = (c as { id: string; code: string; label: string | null }[]).map(
          (x) => ({
            id: x.id,
            code: x.code,
            label: x.label,
          }),
        );
        setCoupons(rows);
        if (rows[0]) setCouponId(rows[0].id);
      })
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    const tick = () => {
      void consoleApi
        .getAnnouncementCampaign(selectedId)
        .then((d) => {
          if (!cancelled) setDetail(d);
          if (
            !cancelled &&
            (d.status === "SENDING" || d.pending > 0)
          ) {
            setTimeout(tick, 1200);
          } else {
            void loadList();
          }
        })
        .catch((e) => {
          if (!cancelled) toast.error((e as Error).message);
        });
    };
    tick();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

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

  async function applyDefaults() {
    setBusy(true);
    try {
      const preview = await consoleApi.previewAnnouncement({
        type,
        couponId: type === "COUPON" ? couponId : undefined,
      });
      setSubject(preview.subject);
      setBodyText(preview.bodyText);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!subject.trim() || !bodyText.trim()) {
      toast.error("Subject and body are required");
      return;
    }
    setBusy(true);
    try {
      const created = (await consoleApi.sendAnnouncement({
        type,
        subject,
        bodyText,
        couponId: type === "COUPON" ? couponId : null,
        saleWindowId: null,
      })) as Detail;
      setSelectedId(created.id);
      await loadList();
      await loadAudience().catch(() => null);
      toast.success("Campaign sending");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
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
          Selected from Customers: {selectedTo.slice(0, 8).join(", ")}
          {selectedTo.length > 8 ? ` +${selectedTo.length - 8} more` : ""}.
          Store blasts still go to opted-in shoppers — copy these for a personal
          mail.
        </p>
      ) : null}

      <div className="console-split console-split--action-wide">
        <div className="space-y-4">
          <Panel>
            <PanelHeader
              title="Compose"
              description="Announcement emails for opted-in shoppers with verified profile email."
            />
            <label className="mb-3 block">
              <FieldLabel>Template</FieldLabel>
              <ListSelect
                className="w-full"
                value={type}
                onChange={(v) => setType(v as typeof type)}
                options={[
                  { value: "OTHER", label: "Custom message" },
                  { value: "COUPON", label: "From live offer" },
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
                    detail: c.label || undefined,
                  }))}
                  placeholder="Select offer"
                />
              </label>
            ) : null}
            <div className="mb-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void applyDefaults()}
              >
                Load defaults
              </Button>
            </div>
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
            <div className="mb-3 rounded-[8px] border border-line bg-[var(--paper-deep)] px-3 py-2.5 text-[13px]">
              <p className="font-medium text-ink">
                Announcement emails on:{" "}
                <span className="tabular-nums text-[var(--accent)]">
                  {audience?.optedIn ?? "…"}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted">
                Sends to{" "}
                <span className="tabular-nums text-[var(--accent)]">
                  {audience?.optedInWithEmail ?? "…"}
                </span>{" "}
                verified profile email
                {(audience?.optedInWithEmail ?? 0) === 1 ? "" : "s"} with
                opt-in enabled.
              </p>
              {audience && audience.optedInWithEmail < 1 ? (
                <p className="mt-2 text-xs text-[var(--accent)]">
                  Nobody qualifies yet — shoppers need verified profile email and
                  announcement emails turned on.
                </p>
              ) : null}
            </div>
            <Button
              loading={busy}
              disabled={
                !subject.trim() ||
                !bodyText.trim() ||
                (audience != null && audience.optedInWithEmail < 1)
              }
              onClick={() => void send()}
            >
              Send announcement
            </Button>
          </Panel>

          <Panel flush className="overflow-hidden">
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
              <table className="console-table">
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
                      <td className="max-w-[12rem] truncate">{c.subject}</td>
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
            )}
          </Panel>
        </div>

        <Panel>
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
