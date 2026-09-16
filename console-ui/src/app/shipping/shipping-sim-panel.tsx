"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  EmptyState,
  Panel,
  SoftBadge,
  StatTile,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { usePollingResource } from "@/hooks/use-polling-resource";
import {
  consoleApi,
  type ApiDeliverySim,
  type ApiShipmentScan,
  type ApiSimAwaiting,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const FALLBACK_STAGES = [
  "Manifested",
  "In Transit",
  "At hub",
  "Out for delivery",
  "Delivered",
];

type Lane = "awaiting" | "network" | "done";

function scanTime(sc: ApiShipmentScan & { scannedAt?: string }) {
  return sc.at || sc.scannedAt || "";
}

function simRunLabel(s: ApiDeliverySim) {
  if (s.kind === "RVP" || s.kind === "RVP_FAIL") {
    return (
      s.ticket?.ticketNumber ||
      s.ticket?.order?.orderNumber ||
      s.awbCode
    );
  }
  return s.shipment?.order?.orderNumber || s.awbCode;
}

function stageLabel(status: string) {
  const s = status.toLowerCase();
  if (s.includes("manifest")) return "Manifested";
  if (s.includes("undeliver") || s.includes("ndr")) return "Undelivered";
  if (s.includes("rto")) return status;
  if (s.includes("fail") || s.includes("cancel")) return "Pickup failed";
  if (s.includes("transit")) return "In Transit";
  if (s.includes("hub") || s.includes("warehouse") || s === "pending")
    return "At hub";
  if (s.includes("out for") || s.includes("ofd") || s.includes("dispatch"))
    return "Out for delivery";
  if (s.includes("deliver")) return "Delivered";
  return status;
}

function formatCountdown(ms: number) {
  if (ms <= 0) return "due";
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function ShippingSimPanel() {
  const toast = useToast();
  const now = useNow(1000);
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
    rvpStages?: {
      status: string;
      location?: string;
      instructions?: string;
      delayMs: number;
    }[];
    rtoStages?: {
      status: string;
      location?: string;
      instructions?: string;
      delayMs: number;
    }[];
    rvpFailStages?: {
      status: string;
      location?: string;
      instructions?: string;
      delayMs: number;
    }[];
  } | null>(null);
  const [awaiting, setAwaiting] = useState<ApiSimAwaiting[]>([]);
  const [active, setActive] = useState<ApiDeliverySim[]>([]);
  const [completed, setCompleted] = useState<ApiDeliverySim[]>([]);
  const [lane, setLane] = useState<Lane>("network");
  const [selectedKind, setSelectedKind] = useState<"run" | "awaiting">("run");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApiDeliverySim | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const selectedKindRef = useRef<"run" | "awaiting">("run");
  selectedIdRef.current = selectedId;
  selectedKindRef.current = selectedKind;
  const focusOrderRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      focusOrderRef.current = new URLSearchParams(window.location.search).get(
        "orderId",
      );
    } catch {
      focusOrderRef.current = null;
    }
  }, []);

  const loadList = useCallback(async () => {
    try {
      const [m, wait, a, c] = await Promise.all([
        consoleApi.shippingMeta(),
        consoleApi.listAwaitingPickupSims().catch(() => [] as ApiSimAwaiting[]),
        consoleApi.listDeliverySims(),
        consoleApi.listCompletedDeliverySims(),
      ]);
      setMeta({
        provider: m.provider,
        simAfterPickup: m.simAfterPickup,
        simPickup: Boolean(m.simPickup),
        delayScale: m.delayScale,
        stages: m.stages,
        rvpStages: m.rvpStages,
        rtoStages: m.rtoStages,
        rvpFailStages: m.rvpFailStages,
      });
      setAwaiting(wait);
      setActive(a);
      setCompleted(c);

      const focus = focusOrderRef.current;
      if (focus) {
        const run =
          a.find((s) => s.shipment?.orderId === focus) ||
          c.find((s) => s.shipment?.orderId === focus);
        const waitRow = wait.find((s) => s.orderId === focus);
        if (run) {
          setSelectedKind("run");
          setSelectedId(run.id);
          setLane(run.status === "COMPLETED" ? "done" : "network");
          focusOrderRef.current = null;
        } else if (waitRow) {
          setSelectedKind("awaiting");
          setSelectedId(waitRow.id);
          setLane("awaiting");
          focusOrderRef.current = null;
        }
      }

      if (!selectedIdRef.current) {
        if (a[0]) {
          setSelectedKind("run");
          setSelectedId(a[0].id);
          setLane("network");
        } else if (wait[0]) {
          setSelectedKind("awaiting");
          setSelectedId(wait[0].id);
          setLane("awaiting");
        }
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  usePollingResource(loadList, { intervalMs: 8_000, immediate: false });

  useEffect(() => {
    if (selectedKind !== "run" || !selectedId) {
      setDetail(null);
    }
  }, [selectedId, selectedKind]);

  usePollingResource(
    async () => {
      if (selectedKind !== "run" || !selectedId) return;
      try {
        setDetail(await consoleApi.getDeliverySim(selectedId));
      } catch {
        setDetail(null);
      }
    },
    {
      intervalMs: 4_000,
      enabled: selectedKind === "run" && Boolean(selectedId),
      immediate: true,
    },
  );

  const selectedAwaiting =
    selectedKind === "awaiting"
      ? awaiting.find((s) => s.id === selectedId) ?? null
      : null;
  const selected =
    selectedKind === "run"
      ? (detail ??
        active.find((s) => s.id === selectedId) ??
        completed.find((s) => s.id === selectedId) ??
        null)
      : null;
  const scans = useMemo(
    () => selected?.scans ?? selected?.shipment?.scans ?? [],
    [selected],
  );
  const step = selected?.stepIndex ?? 0;
  const total = selected?.totalSteps ?? FALLBACK_STAGES.length;
  const isRvp = selected?.kind === "RVP" || selected?.kind === "RVP_FAIL";
  const isForward = selected?.kind === "FORWARD" || selected?.kind === "FORWARD_RTO";
  const laneStages =
    selected?.kind === "FORWARD_RTO" && meta?.rtoStages?.length
      ? meta.rtoStages
      : selected?.kind === "RVP_FAIL" && meta?.rvpFailStages?.length
        ? meta.rvpFailStages
        : isRvp && meta?.rvpStages?.length
          ? meta.rvpStages
          : meta?.stages;
  const stageLabels = useMemo(() => {
    if (laneStages?.length) {
      return laneStages.map((s) => stageLabel(s.status));
    }
    return FALLBACK_STAGES;
  }, [laneStages]);

  const simOn =
    meta?.simAfterPickup ||
    (meta?.provider || "").toLowerCase() === "simulator";
  const providerName = meta?.provider || "—";

  const nextDueMs = useMemo(() => {
    if (!selected || selected.status !== "RUNNING" || !laneStages?.length) {
      return null;
    }
    const idx = Math.min(selected.stepIndex, laneStages.length - 1);
    const due =
      new Date(selected.startedAt).getTime() + laneStages[idx].delayMs;
    return due - now;
  }, [selected, laneStages, now]);

  const progressPct = useMemo(() => {
    if (!selected) return 0;
    if (selected.status === "COMPLETED") return 100;
    return Math.round((Math.min(step, total) / total) * 100);
  }, [selected, step, total]);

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
      toast.success(
        isRvp
          ? "Return delivered to warehouse — inward is ready for QA"
          : "Simulation completed — order marked delivered",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function forceRto(id: string) {
    setBusy(`rto-${id}`);
    try {
      await consoleApi.forceSimRto(id);
      await loadList();
      toast.success("RTO simulated — pack failed, stock restocked, refund ticket opened");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function forceRvpFail(id: string) {
    setBusy(`rvp-fail-${id}`);
    try {
      await consoleApi.forceSimRvpFail(id);
      await loadList();
      toast.success("Pickup failed — ticket stays on Support as FAILED");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function simulatePickup(row: ApiSimAwaiting) {
    setBusy(`pickup-${row.id}`);
    try {
      const res = await consoleApi.readyForPickup(row.orderId);
      await loadList();
      if (res.simulation?.runId) {
        setSelectedKind("run");
        setSelectedId(res.simulation.runId);
        setLane("network");
      } else {
        setLane("network");
      }
      toast.success(
        res.simulation?.started
          ? "Pickup scheduled — first-mile scans started"
          : "Pickup scheduled",
      );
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

  function selectAwaiting(id: string) {
    setLane("awaiting");
    setSelectedKind("awaiting");
    setSelectedId(id);
  }

  function selectRun(id: string, nextLane: Lane) {
    setLane(nextLane);
    setSelectedKind("run");
    setSelectedId(id);
  }

  const origin = isRvp
    ? "Customer"
    : selected?.shipment?.warehouse?.code ||
      selectedAwaiting?.warehouse?.code ||
      "Origin";
  const destCity = isRvp
    ? "Warehouse"
    : selected?.shipment?.order?.shippingCity ||
      selected?.shipment?.order?.shippingPincode ||
      "Consignee";

  return (
    <>
      <ol className="sim-flow mb-4">
        <li>
          <span>1</span> Waybill + label
        </li>
        <li>
          <span>2</span> Pickup request
        </li>
        <li>
          <span>3</span> Network scans
        </li>
        <li>
          <span>4</span> Delivered
        </li>
      </ol>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatTile
          label="Awaiting pickup"
          value={String(awaiting.length)}
          hint="Labelled — no scans yet"
        />
        <StatTile
          label="In network"
          value={String(active.length)}
          hint="Simulated Delhivery scans"
          tone={active.length ? "info" : "default"}
        />
        <StatTile
          label="Delivered"
          value={String(completed.length)}
          hint="Recent completed runs"
          tone={completed.length ? "success" : "default"}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <SoftBadge tone={simOn ? "olive" : "terracotta"}>
          {providerName}
        </SoftBadge>
        <SoftBadge>
          {meta?.simAfterPickup
            ? "Post-pickup scans: on"
            : "Post-pickup scans: off"}
        </SoftBadge>
        {meta?.simPickup ? (
          <SoftBadge>Pickup API: simulated</SoftBadge>
        ) : (
          <SoftBadge>Pickup API: live</SoftBadge>
        )}
        {meta?.delayScale != null ? (
          <SoftBadge>Delay ×{meta.delayScale}</SoftBadge>
        ) : null}
      </div>

      <div className="console-split console-split--action-wide">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={6} />
          ) : (
            <div>
              {(
                [
                  ["awaiting", "Awaiting pickup", awaiting.length],
                  ["network", "In network", active.length],
                  ["done", "Delivered", completed.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLane(id)}
                  className={`flex w-full items-center justify-between border-b border-line px-4 py-2 text-left text-[10px] font-semibold uppercase tracking-wider ${
                    lane === id ? "bg-[var(--accent-soft)] text-ink" : "text-muted"
                  }`}
                >
                  {label}
                  <span className="font-mono text-[11px]">{count}</span>
                </button>
              ))}

              {lane === "awaiting" ? (
                <ul>
                  {awaiting.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => selectAwaiting(s.id)}
                        className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${
                          selectedKind === "awaiting" && s.id === selectedId
                            ? "bg-[rgba(148,163,184,0.14)]"
                            : "hover:bg-[var(--paper-deep)]/40"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {s.order?.orderNumber || s.awbCode}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
                            {s.awbCode}
                          </span>
                        </span>
                        <SoftBadge>{s.warehouse?.code || "WH"}</SoftBadge>
                      </button>
                    </li>
                  ))}
                  {awaiting.length === 0 ? (
                    <li className="px-4 py-8 text-center text-sm text-muted">
                      No labelled parcels waiting. Generate a waybill in Pick
                      &amp; pack first.
                    </li>
                  ) : null}
                </ul>
              ) : null}

              {lane === "network" ? (
                <ul>
                  {active.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => selectRun(s.id, "network")}
                        className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${
                          selectedKind === "run" && s.id === selectedId
                            ? "bg-[rgba(148,163,184,0.14)]"
                            : "hover:bg-[var(--paper-deep)]/40"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {simRunLabel(s)}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
                            {s.kind === "RVP" || s.kind === "RVP_FAIL"
                              ? `${s.kind === "RVP_FAIL" ? "RVP fail" : "RVP"} · ${s.awbCode}`
                              : s.kind === "FORWARD_RTO"
                                ? `RTO · ${s.awbCode}`
                                : s.awbCode}
                          </span>
                        </span>
                        <SoftBadge tone="terracotta">
                          {s.stepIndex + 1}/{s.totalSteps ?? stageLabels.length}
                        </SoftBadge>
                      </button>
                    </li>
                  ))}
                  {active.length === 0 ? (
                    <li className="px-4 py-8 text-center text-sm text-muted">
                      Nothing in the network. Request pickup on a labelled
                      waybill.
                    </li>
                  ) : null}
                </ul>
              ) : null}

              {lane === "done" ? (
                <ul>
                  {completed.slice(0, 12).map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => selectRun(s.id, "done")}
                        className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm ${
                          selectedKind === "run" && s.id === selectedId
                            ? "bg-[rgba(148,163,184,0.14)]"
                            : "hover:bg-[var(--paper-deep)]/40"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {simRunLabel(s)}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {s.completedAt ? formatDate(s.completedAt) : ""}
                          </span>
                        </span>
                        <SoftBadge tone="olive">Delivered</SoftBadge>
                      </button>
                    </li>
                  ))}
                  {completed.length === 0 ? (
                    <li className="px-4 py-8 text-center text-sm text-muted">
                      No completed runs yet.
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          )}
        </Panel>

        <Panel>
          {selectedAwaiting ? (
            <div className="sim-detail">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    First mile
                  </p>
                  <h2 className="mt-1 text-base font-semibold">
                    {selectedAwaiting.order?.orderNumber || "Shipment"}
                  </h2>
                  <p className="mt-1 font-mono text-xs">{selectedAwaiting.awbCode}</p>
                </div>
                <SoftBadge>Waiting for pickup</SoftBadge>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Delhivery does not start tracking when the waybill is created.
                The packing slip is printed, then a pickup request is raised.
                Scans begin after the field executive collects the parcel.
              </p>
              <div className="sim-route mt-5">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted">
                    Pickup
                  </p>
                  <p className="font-medium">
                    {selectedAwaiting.warehouse?.name ||
                      selectedAwaiting.warehouse?.code ||
                      "Warehouse"}
                  </p>
                </div>
                <div className="sim-route-line" aria-hidden />
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted">
                    Next
                  </p>
                  <p className="font-medium">Network scans</p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  loading={busy === `pickup-${selectedAwaiting.id}`}
                  onClick={() => void simulatePickup(selectedAwaiting)}
                >
                  {meta?.simPickup || simOn
                    ? "Simulate pickup"
                    : "Request pickup"}
                </Button>
                {selectedAwaiting.orderId ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void consoleApi
                        .printShippingLabel(selectedAwaiting.orderId, undefined, {
                          orderNumber: selectedAwaiting.order?.orderNumber,
                          awb: selectedAwaiting.awbCode || undefined,
                        })
                        .catch((e) => toast.error((e as Error).message))
                    }
                  >
                    Print packing slip
                  </Button>
                ) : null}
                {selectedAwaiting.awbCode ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyAwb(selectedAwaiting.awbCode!)}
                  >
                    Copy AWB
                  </Button>
                ) : null}
              </div>
            </div>
          ) : !selected ? (
            <EmptyState
              title="Select a shipment"
              description="Generate a waybill in Pick & pack, then request pickup. The simulator only plays scans after that — same as Delhivery."
            />
          ) : (
            <div className="sim-detail">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    {selected.status === "COMPLETED"
                      ? isRvp
                        ? "Received at warehouse"
                        : "Delivered"
                      : isRvp
                        ? "Reverse in network"
                        : "In network"}
                  </p>
                  <h2 className="mt-1 text-base font-semibold">
                    {simRunLabel(selected)}
                  </h2>
                  <p className="mt-1 font-mono text-xs">{selected.awbCode}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SoftBadge
                    tone={
                      selected.status === "COMPLETED" ? "olive" : "terracotta"
                    }
                  >
                    {selected.status === "COMPLETED"
                      ? "Delivered"
                      : `${Math.min(step + 1, total)} / ${total}`}
                  </SoftBadge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyAwb(selected.awbCode)}
                  >
                    Copy AWB
                  </Button>
                </div>
              </div>

              <div className="sim-route mt-5">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted">
                    Origin
                  </p>
                  <p className="font-medium">{origin}</p>
                </div>
                <div className="sim-route-line" aria-hidden />
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-muted">
                    Destination
                  </p>
                  <p className="font-medium">{destCity}</p>
                </div>
              </div>

              <div className="sim-progress mt-4">
                <div
                  className="sim-progress-bar"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-muted">
                {selected.status === "RUNNING" ? (
                  <>
                    Next scan{" "}
                    <span className="font-mono text-ink">
                      {nextDueMs == null ? "—" : formatCountdown(nextDueMs)}
                    </span>
                    {meta?.stages?.[step]?.status
                      ? ` · ${stageLabel(meta.stages[step].status)}`
                      : ""}
                  </>
                ) : (
                  "Journey complete"
                )}
              </p>

              <ol className="sim-journey mt-6">
                {stageLabels.map((label, i) => {
                  const done = i < step || selected.status === "COMPLETED";
                  const here = i === step && selected.status === "RUNNING";
                  const loc =
                    meta?.stages?.[i]?.location ||
                    scans[i]?.location ||
                    (i === 0 ? origin : i === stageLabels.length - 1 ? destCity : "");
                  const inst = meta?.stages?.[i]?.instructions;
                  return (
                    <li
                      key={`${label}-${i}`}
                      className={
                        done ? "is-done" : here ? "is-here" : "is-todo"
                      }
                    >
                      <span className="sim-journey-dot" />
                      <div>
                        <p className="font-medium">{label}</p>
                        <p className="text-[11px] text-muted">
                          {[loc, inst].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <ol className="sim-scans mt-5">
                {scans.length === 0 ? (
                  <li className="text-xs text-muted">Waiting for first scan…</li>
                ) : (
                  [...scans].reverse().map((sc, i) => (
                    <li key={`${scanTime(sc)}-${i}`}>
                      <span className="font-medium">{sc.status}</span>
                      {sc.location ? (
                        <span className="text-muted"> · {sc.location}</span>
                      ) : null}
                      {sc.instructions ? (
                        <span className="mt-0.5 block text-[11px] text-muted">
                          {sc.instructions}
                        </span>
                      ) : null}
                      <span className="block text-[11px] text-muted">
                        {formatDate(scanTime(sc))}
                      </span>
                    </li>
                  ))
                )}
              </ol>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {selected.status === "RUNNING" ? (
                  <>
                    <Button
                      size="sm"
                      loading={busy === `next-${selected.id}`}
                      onClick={() => void forceNext(selected.id)}
                    >
                      Next scan now
                    </Button>
                    {isForward && selected.kind !== "FORWARD_RTO" ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `done-${selected.id}`}
                          onClick={() => void forceComplete(selected.id)}
                        >
                          Jump to delivered
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `rto-${selected.id}`}
                          onClick={() => void forceRto(selected.id)}
                        >
                          Simulate RTO
                        </Button>
                      </>
                    ) : null}
                    {selected.kind === "RVP" ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `done-${selected.id}`}
                          onClick={() => void forceComplete(selected.id)}
                        >
                          Complete to warehouse
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === `rvp-fail-${selected.id}`}
                          onClick={() => void forceRvpFail(selected.id)}
                        >
                          Simulate pickup failed
                        </Button>
                      </>
                    ) : null}
                  </>
                ) : (
                  <p className="text-xs text-muted">Simulation finished.</p>
                )}
                {selected.shipment?.orderId ? (
                  <Link
                    href={`/orders/${selected.shipment.orderId}`}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Order
                  </Link>
                ) : null}
              </div>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
