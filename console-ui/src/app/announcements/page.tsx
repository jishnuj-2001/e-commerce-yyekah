"use client";

import { useCallback, useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

type Campaign = Awaited<
  ReturnType<typeof consoleApi.listAnnouncementCampaigns>
>[number];

type Detail = Awaited<
  ReturnType<typeof consoleApi.getAnnouncementCampaign>
>;

export default function AnnouncementsPage() {
  const toast = useToast();
  const [type, setType] = useState<"COUPON" | "SALE" | "OTHER">("OTHER");
  const [couponId, setCouponId] = useState("");
  const [saleId, setSaleId] = useState("");
  const [coupons, setCoupons] = useState<{ id: string; code: string }[]>([]);
  const [sales, setSales] = useState<{ id: string; name: string }[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<Campaign[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    const rows = await consoleApi.listAnnouncementCampaigns();
    setList(rows);
  }, []);

  useEffect(() => {
    Promise.all([
      loadList(),
      consoleApi.listCoupons().catch(() => []),
      consoleApi.listSales().catch(() => []),
    ])
      .then(([, c, s]) => {
        setCoupons(
          (c as { id: string; code: string }[]).map((x) => ({
            id: x.id,
            code: x.code,
          })),
        );
        setSales(
          (s as { id: string; name: string }[]).map((x) => ({
            id: x.id,
            name: x.name,
          })),
        );
        if ((c as { id: string }[])[0]) setCouponId((c as { id: string }[])[0].id);
        if ((s as { id: string }[])[0]) setSaleId((s as { id: string }[])[0].id);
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

  async function applyDefaults() {
    setBusy(true);
    try {
      const preview = await consoleApi.previewAnnouncement({
        type,
        couponId: type === "COUPON" ? couponId : undefined,
        saleWindowId: type === "SALE" ? saleId : undefined,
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
    setBusy(true);
    try {
      const created = (await consoleApi.sendAnnouncement({
        type,
        subject,
        bodyText,
        couponId: type === "COUPON" ? couponId : null,
        saleWindowId: type === "SALE" ? saleId : null,
      })) as Detail;
      setSelectedId(created.id);
      await loadList();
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
    <RequireRole roles={["OWNER", "ADMIN"]}>
      <PageHeader
        eyebrow="Storefront"
        title="Announcements"
        description="Email opted-in customers about coupons, sales, or custom news. Delivery uses mock email until Resend is configured."
      />

      <div className="console-split">
        <div className="space-y-4">
          <Panel>
            <PanelHeader
              title="Compose"
              description="Pick a type — defaults come from the promo, then edit freely."
            />
            <SegmentedControl
              className="mb-3"
              value={type}
              onChange={(v) => setType(v as typeof type)}
              options={[
                { value: "COUPON", label: "Coupon" },
                { value: "SALE", label: "Sale" },
                { value: "OTHER", label: "Other" },
              ]}
            />
            {type === "COUPON" ? (
              <label className="mb-3 block">
                <FieldLabel>Coupon</FieldLabel>
                <ListSelect
                  className="w-full"
                  value={couponId}
                  onChange={setCouponId}
                  options={coupons.map((c) => ({
                    value: c.id,
                    label: c.code,
                  }))}
                />
              </label>
            ) : null}
            {type === "SALE" ? (
              <label className="mb-3 block">
                <FieldLabel>Sale window</FieldLabel>
                <ListSelect
                  className="w-full"
                  value={saleId}
                  onChange={setSaleId}
                  options={sales.map((s) => ({
                    value: s.id,
                    label: s.name,
                  }))}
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
            <Button
              loading={busy}
              disabled={!subject.trim() || !bodyText.trim()}
              onClick={() => void send()}
            >
              Send announcement
            </Button>
          </Panel>

          <Panel flush>
            <div className="border-b border-line px-3.5 py-2.5">
              <h2 className="text-sm font-semibold">History</h2>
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
                  {list.map((c) => (
                    <tr
                      key={c.id}
                      className={
                        c.id === selectedId
                          ? "cursor-pointer bg-cream-muted/80"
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
                  {list.length === 0 ? (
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
                  className="h-full bg-terracotta transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Audience</dt>
                  <dd className="tabular-nums">{detail.total}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Sent</dt>
                  <dd className="tabular-nums">{detail.sent}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Left</dt>
                  <dd className="tabular-nums">{detail.pending}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Success</dt>
                  <dd className="tabular-nums">{detail.succeeded}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Failed</dt>
                  <dd className="tabular-nums text-terracotta">{detail.failed}</dd>
                </div>
              </dl>
              {detail.failures?.length ? (
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
                    Failure list
                  </p>
                  <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
                    {detail.failures.map((f) => (
                      <li key={f.id} className="border border-line px-2 py-1.5">
                        <p className="font-medium">{f.email}</p>
                        <p className="text-muted">{f.errorMessage || "Unknown"}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs text-muted">No failures recorded.</p>
              )}
            </div>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}
