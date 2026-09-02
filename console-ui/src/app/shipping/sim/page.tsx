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

const STAGES = [
  "Manifested",
  "In Transit",
  "At hub",
  "Out for delivery",
  "Delivered",
];

function scanTime(sc: ApiShipmentScan & { scannedAt?: string }) {
  return sc.at || sc.scannedAt || "";
}

export default function DeliverySimPage() {
  const toast = useToast();
  const [meta, setMeta] = useState<{
    provider: string;
    simAfterPickup: boolean;
    simPickup: boolean;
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
        simPickup: Boolean((m as { simPickup?: boolean }).simPickup),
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
  const total = selected?.totalSteps ?? STAGES.length;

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
        description="After Ready for pickup, we play Delhivery-shaped scan webhooks for about 5 minutes so you can check customer tracking and emails."
      />

      <p className="mb-4 text-xs text-muted">
        {meta?.simAfterPickup
          ? "Sim scans are on — not live Delhivery push."
          : "Sim is off. Set DELHIVERY_SIM_AFTER_PICKUP=true to use this desk."}{" "}
        <Link href="/pick-pack" className="text-[var(--accent)] hover:underline">
          Back to Pick & Pack
        </Link>
      </p>

      <div className="console-split">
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
                        {s.stepIndex + 1}/{s.totalSteps ?? STAGES.length}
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
            <p className="text-sm text-muted">Select a running simulation.</p>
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

              <ol className="mt-4 grid grid-cols-5 gap-1">
                {STAGES.map((label, i) => {
                  const done = i < step || selected.status === "COMPLETED";
                  const here = i === step && selected.status === "RUNNING";
                  return (
                    <li key={label} className="min-w-0 text-center">
                      <div
                        className={`h-1.5 w-full rounded-full ${
                          done || here ? "bg-[var(--accent)]" : "bg-line"
                        }`}
                      />
                      <p
                        className={`mt-1 truncate text-[9px] uppercase tracking-wide ${
                          here ? "text-ink" : "text-muted"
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
                  ? " · auto-advances over ~5 minutes"
                  : ""}
              </p>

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
