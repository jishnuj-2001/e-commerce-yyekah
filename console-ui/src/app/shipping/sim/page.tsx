"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi, type ApiDeliverySim, type ApiShipmentScan } from "@/lib/api";
import { delhiveryPublicTrackUrl } from "@/lib/delhivery-track";
import { formatDate } from "@/lib/mock-data";

const FALLBACK_STAGES = [
  "Manifested",
  "In Transit",
  "At hub",
  "Out for delivery",
  "Delivered",
];

function scanTime(sc: ApiShipmentScan & { scannedAt?: string }) {
  return sc.at || sc.scannedAt || "";
}

function stageLabel(status: string) {
  const s = status.toLowerCase();
  if (s.includes("manifest")) return "Manifested";
  if (s.includes("transit")) return "In Transit";
  if (s.includes("hub") || s.includes("warehouse")) return "At hub";
  if (s.includes("out for") || s.includes("ofd")) return "Out for delivery";
  if (s.includes("deliver")) return "Delivered";
  return status;
}

export default function DeliverySimPage() {
  const toast = useToast();
  const [meta, setMeta] = useState<{
    provider: string;
    simAfterPickup: boolean;
    simPickup: boolean;
    delayScale?: number;
    stages?: {
      status: string;
      location?: string;
      instructions?: string;
      delayMs: number;
    }[];
  } | null>(null);
  const [active, setActive] = useState<ApiDeliverySim[]>([]);
  const [completed, setCompleted] = useState<ApiDeliverySim[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApiDeliverySim | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const loadList = useCallback(async () => {
    try {
      const [m, a, c] = await Promise.all([
        consoleApi.shippingMeta(),
        consoleApi.listDeliverySims(),
        consoleApi.listCompletedDeliverySims(),
      ]);
      setMeta({
        provider: m.provider,
        simAfterPickup: m.simAfterPickup,
        simPickup: Boolean(m.simPickup),
        delayScale: m.delayScale,
        stages: m.stages,
      });
      setActive(a);
      setCompleted(c);
      if (!selectedIdRef.current && a[0]) setSelectedId(a[0].id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadList();
    const t = setInterval(() => void loadList(), 8000);
    return () => clearInterval(t);
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    const pull = () => {
      void consoleApi
        .getDeliverySim(selectedId)
        .then((d) => {
          if (!cancelled) setDetail(d);
        })
        .catch(() => {
          if (!cancelled) setDetail(null);
        });
    };
    pull();
    const t = setInterval(pull, 4000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [selectedId]);

  const selected = detail ?? active.find((s) => s.id === selectedId) ?? null;
  const scans = useMemo(
    () => selected?.shipment?.scans ?? [],
    [selected?.shipment?.scans],
  );
  const step = selected?.stepIndex ?? 0;
  const total = selected?.totalSteps ?? FALLBACK_STAGES.length;
  const stageLabels = useMemo(() => {
    if (meta?.stages?.length) {
      return meta.stages.map((s) => stageLabel(s.status));
    }
    return FALLBACK_STAGES;
  }, [meta?.stages]);

  const simOn =
    meta?.simAfterPickup ||
    (meta?.provider || "").toLowerCase() === "simulator";
  const providerName = meta?.provider || "—";

  async function forceNext(id: string) {
    setBusy(`next-${id}`);
    try {
      await consoleApi.forceSimNext(id);
      const d = await consoleApi.getDeliverySim(id);
      setDetail(d);
      await loadList();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function forceComplete(id: string) {
    setBusy(`done-${id}`);
    try {
      await consoleApi.forceSimComplete(id);
      await loadList();
      toast.success("Simulation completed — order marked delivered");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function copyAwb(awb: string) {
    try {
      await navigator.clipboard.writeText(awb);
      toast.success("AWB copied");
    } catch {
      toast.error("Could not copy");
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Testing"
        title="Delivery simulator"
        description="After Ready for pickup, we play Delhivery-shaped scan webhooks so you can check customer tracking and emails."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <SoftBadge tone={simOn ? "olive" : "terracotta"}>
          Provider {providerName}
        </SoftBadge>
        <SoftBadge>
          {meta?.simAfterPickup ? "Post-pickup sim on" : "Post-pickup sim off"}
        </SoftBadge>
        {meta?.simPickup ? <SoftBadge>Pickup sim on</SoftBadge> : null}
        {!simOn ? (
          <p className="text-muted">
            Sim is off. Set{" "}
            <code className="rounded bg-[var(--paper-deep)] px-1 py-0.5 font-mono text-[11px]">
              SHIPPING_PROVIDER=simulator
            </code>{" "}
            (and enable post-pickup sim if needed).
          </p>
        ) : (
          <Link href="/pick-pack" className="text-[var(--accent)] hover:underline">
            Back to Pick & Pack
          </Link>
        )}
      </div>

      <div className="console-split console-split--action-wide">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <div>
              <p className="border-b border-line px-4 py-2 text-[10px] uppercase tracking-wider text-muted">
                Running
              </p>
              <ul>
                {active.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(s.id)}
                      className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${
                        s.id === selectedId
                          ? "bg-[rgba(148,163,184,0.14)]"
                          : "hover:bg-[var(--paper-deep)]/40"
                      }`}
                    >
                      <span>
                        <span className="font-medium">
                          {s.shipment?.order?.orderNumber || s.awbCode}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-muted">
                          {s.awbCode}
                        </span>
                      </span>
                      <SoftBadge>
                        {s.stepIndex + 1}/{s.totalSteps ?? stageLabels.length}
                      </SoftBadge>
                    </button>
                  </li>
                ))}
                {active.length === 0 ? (
                  <li className="px-4 py-8 text-center text-sm text-muted">
                    No running sims. Mark an order Ready for pickup first.
                  </li>
                ) : null}
              </ul>
              {completed.length > 0 ? (
                <>
                  <p className="border-y border-line px-4 py-2 text-[10px] uppercase tracking-wider text-muted">
                    Completed
                  </p>
                  <ul>
                    {completed.slice(0, 8).map((s) => (
                      <li
                        key={s.id}
                        className="px-4 py-2 text-[12px] text-muted"
                      >
                        {s.shipment?.order?.orderNumber || s.awbCode}
                        {s.completedAt ? ` · ${formatDate(s.completedAt)}` : ""}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          )}
        </Panel>

        <Panel>
          {!selected ? (
            <div className="space-y-4">
              <p className="text-sm text-muted">Select a running simulation.</p>
              {meta ? (
                <div className="rounded-[10px] border border-line bg-[var(--paper-deep)]/50 p-3 text-xs">
                  <p className="font-semibold text-ink">Sim config</p>
                  <p className="mt-1 text-muted">
                    delayScale:{" "}
                    <span className="font-mono text-ink">
                      {meta.delayScale ?? "—"}
                    </span>
                  </p>
                  {meta.stages?.length ? (
                    <ul className="mt-2 space-y-1 text-muted">
                      {meta.stages.map((s, i) => (
                        <li key={`${s.status}-${i}`}>
                          {stageLabel(s.status)} ·{" "}
                          {Math.round(s.delayMs / 1000)}s
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    {selected.shipment?.order?.orderNumber || "Shipment"}
                  </h2>
                  <p className="mt-1 font-mono text-xs">{selected.awbCode}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyAwb(selected.awbCode)}
                  >
                    Copy AWB
                  </Button>
                  {selected.shipment?.orderId ? (
                    <Link
                      href={`/orders/${selected.shipment.orderId}`}
                      className="text-xs text-[var(--accent)] hover:underline"
                    >
                      Order
                    </Link>
                  ) : null}
                  <a
                    href={delhiveryPublicTrackUrl(selected.awbCode)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Delhivery
                  </a>
                </div>
              </div>

              <ol className="sim-stage-rail mt-5 flex gap-1">
                {stageLabels.map((label, i) => {
                  const done = i < step || selected.status === "COMPLETED";
                  const here = i === step && selected.status === "RUNNING";
                  return (
                    <li key={`${label}-${i}`} className="min-w-0 flex-1 text-center">
                      <div
                        className={`sim-stage-bar h-2 w-full rounded-full ${
                          done
                            ? "bg-[var(--accent)]"
                            : here
                              ? "sim-stage-bar--pulse bg-[var(--accent)]"
                              : "bg-line"
                        }`}
                      />
                      <p
                        className={`mt-1.5 truncate text-[9px] uppercase tracking-wide ${
                          here ? "font-semibold text-ink" : "text-muted"
                        }`}
                      >
                        {label}
                      </p>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-[11px] text-muted">
                Step {Math.min(step + 1, total)} of {total}
                {selected.status === "RUNNING"
                  ? " · auto-advances on delay scale"
                  : ""}
              </p>

              {meta ? (
                <div className="mt-3 rounded-[8px] border border-line px-3 py-2 text-[11px] text-muted">
                  delayScale{" "}
                  <span className="font-mono text-ink">
                    {meta.delayScale ?? "—"}
                  </span>
                  {meta.stages?.[step] ? (
                    <>
                      {" "}
                      · next delay{" "}
                      <span className="font-mono text-ink">
                        {Math.round(meta.stages[step].delayMs / 1000)}s
                      </span>
                    </>
                  ) : null}
                </div>
              ) : null}

              <ol className="mt-4 max-h-72 space-y-2 overflow-y-auto border-t border-line pt-3">
                {scans.length === 0 ? (
                  <li className="text-xs text-muted">Waiting for first scan…</li>
                ) : (
                  scans.map((sc, i) => (
                    <li
                      key={`${scanTime(sc)}-${i}`}
                      className="border-b border-line/60 pb-2 text-[12px]"
                    >
                      <span className="font-medium">{sc.status}</span>
                      {sc.location ? ` · ${sc.location}` : ""}
                      {sc.instructions ? (
                        <span className="block text-[11px] text-muted">
                          {sc.instructions}
                        </span>
                      ) : null}
                      <span className="text-muted">
                        {formatDate(scanTime(sc))}
                      </span>
                    </li>
                  ))
                )}
              </ol>

              {selected.status === "RUNNING" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    loading={busy === `next-${selected.id}`}
                    onClick={() => void forceNext(selected.id)}
                  >
                    Next scan now
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === `done-${selected.id}`}
                    onClick={() => void forceComplete(selected.id)}
                  >
                    Jump to delivered
                  </Button>
                </div>
              ) : (
                <p className="mt-4 text-xs text-sage">Simulation finished.</p>
              )}
            </>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}
