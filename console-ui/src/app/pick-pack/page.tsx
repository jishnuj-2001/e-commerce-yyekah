"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { OrderLineThumbs } from "@/components/order-line-thumbs";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  FormSkeleton,
  PageHeader,
  Panel,
  SoftBadge,
  Spinner,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { ListSearch, ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiDeskPack,
  type ApiFulfillmentSession,
  type ApiOrder,
  type ApiWarehouse,
} from "@/lib/api";
import { delhiveryPublicTrackUrl } from "@/lib/delhivery-track";
import { GuidedLinesPanel } from "./guided-lines-panel";
import {
  FailPackReasonDialog,
  formatFailPackReason,
  type FailPackReason,
} from "./fail-pack-reason-dialog";
import {
  OrderStatus,
  STATUS_LABEL,
  formatINR,
  formatDate,
} from "@/lib/mock-data";

type Queue =
  | "to_pick"
  | "packing"
  | "waybill"
  | "ready"
  | "out"
  | "failed"
  | "unassigned";

const PIPELINE: { id: Queue; label: string; hint: string }[] = [
  { id: "to_pick", label: "1 · Pick", hint: "Paid orders" },
  { id: "packing", label: "2 · Pack", hint: "Picked, packing" },
  { id: "waybill", label: "3 · Label", hint: "Weigh & AWB" },
  { id: "ready", label: "4 · Handoff", hint: "Awaiting courier" },
  { id: "out", label: "5 · Out", hint: "With Delhivery" },
  { id: "failed", label: "6 · Failed", hint: "Exception packs" },
];

function suggestedWeightG(items: { quantity: number }[]) {
  const qty = items.reduce((n, i) => n + i.quantity, 0);
  return String(Math.max(250, qty * 250));
}

function scanAt(s: { at?: string; scannedAt?: string }) {
  return s.at || s.scannedAt || "";
}

export default function PickPackPage() {
  const toast = useToast();
  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseFilter, setWarehouseFilter] = useState<string>("ALL");
  const [queue, setQueue] = useState<Queue>("to_pick");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [packList, setPackList] = useState<ApiDeskPack[]>([]);
  const [orderList, setOrderList] = useState<ApiOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [session, setSession] = useState<ApiFulfillmentSession | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [manualAwb, setManualAwb] = useState("");
  const [manualCourier, setManualCourier] = useState("Delhivery");
  const [reassignWhId, setReassignWhId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [shippingProvider, setShippingProvider] = useState<string | null>(null);
  const [simAfterPickup, setSimAfterPickup] = useState(false);
  const [simPickup, setSimPickup] = useState(false);
  const [weightG, setWeightG] = useState("500");
  const [lenCm, setLenCm] = useState("30");
  const [widCm, setWidCm] = useState("25");
  const [htCm, setHtCm] = useState("8");
  const [failDialog, setFailDialog] = useState<{
    packId: string;
    packLabel: string;
    itemName?: string;
    mode: "stage" | "commit";
    lines: {
      orderItemId: string;
      productName: string;
      size: string;
      quantity: number;
      imageUrl?: string | null;
    }[];
  } | null>(null);
  const [laneSwitching, setLaneSwitching] = useState(false);
  const [page, setPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const [queueCounts, setQueueCounts] = useState<Partial<Record<Queue, number>>>(
    {},
  );
  const pageSize = 20;
  const listReqRef = useRef(0);
  const skipLaneUiRef = useRef(false);

  const isPackLane = queue !== "unassigned";
  const selectedPackId = isPackLane ? selectedId : null;
  const pageCount = Math.max(1, Math.ceil(listTotal / pageSize));

  const selectedPack = useMemo(() => {
    if (!order || !selectedPackId) return null;
    return order.packs?.find((p) => p.id === selectedPackId) ?? null;
  }, [order, selectedPackId]);

  const workingOrder = useMemo((): ApiOrder | null => {
    if (!order) return null;
    if (!selectedPackId || !selectedPack) return order;
    const itemIds = new Set(selectedPack.items.map((i) => i.id));
    return {
      ...order,
      items: order.items.filter((i) => itemIds.has(i.id)),
      packs: [selectedPack],
      fulfillmentWarehouseId: selectedPack.warehouse.id,
      fulfillmentWarehouse: selectedPack.warehouse,
    };
  }, [order, selectedPackId, selectedPack]);

  const selected = workingOrder;

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  async function loadQueueCounts() {
    try {
      const base = {
        q: qDebounced || undefined,
        warehouseId:
          warehouseFilter !== "ALL" ? warehouseFilter : undefined,
      };
      const [counts, unassigned] = await Promise.all([
        consoleApi.fulfillmentDeskCounts(base),
        consoleApi.listOrders({
          q: base.q,
          warehouseId: undefined,
          unassigned: true,
          page: 1,
          pageSize: 1,
        }),
      ]);
      setQueueCounts({
        ...counts,
        unassigned: unassigned.total,
      });
    } catch {
      /* non-blocking */
    }
  }

  async function loadList(opts?: {
    silent?: boolean;
    forQueue?: Queue;
    pageOverride?: number;
  }) {
    const req = ++listReqRef.current;
    const targetQueue = opts?.forQueue ?? queue;
    const targetPage = opts?.pageOverride ?? page;
    if (!opts?.silent) setLoading(true);
    try {
      if (targetQueue === "unassigned") {
        const res = await consoleApi.listOrders({
          q: qDebounced || undefined,
          unassigned: true,
          page: targetPage,
          pageSize,
          sort: "newest",
        });
        if (req !== listReqRef.current) return;
        setListTotal(res.total);
        setOrderList(res.items);
        setPackList([]);
        if (!selectedId && res.items[0]) setSelectedId(res.items[0].id);
      } else {
        const res = await consoleApi.listFulfillmentDesk({
          stage: targetQueue,
          q: qDebounced || undefined,
          warehouseId:
            warehouseFilter !== "ALL" ? warehouseFilter : undefined,
          page: targetPage,
          pageSize,
        });
        if (req !== listReqRef.current) return;
        setListTotal(res.total);
        setPackList(res.items);
        setOrderList([]);
        if (!selectedId && res.items[0]) setSelectedId(res.items[0].packId);
      }
    } catch (e) {
      if (req === listReqRef.current) toast.error((e as Error).message);
    } finally {
      if (req !== listReqRef.current) return;
      if (!opts?.silent) {
        setLoading(false);
        setLaneSwitching(false);
      }
    }
  }

  useEffect(() => {
    void consoleApi
      .listWarehouses({ activeOnly: true })
      .then(setWarehouses)
      .catch((e) => toast.error((e as Error).message));
    void consoleApi
      .shippingMeta()
      .then((m) => {
        setSimAfterPickup(m.simAfterPickup);
        setSimPickup(Boolean(m.simPickup));
        setShippingProvider(m.provider);
      })
      .catch(() => setShippingProvider(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPage(1);
  }, [queue, warehouseFilter, qDebounced]);

  useEffect(() => {
    const silent = skipLaneUiRef.current;
    skipLaneUiRef.current = false;
    if (!silent && page === 1) {
      setLaneSwitching(true);
      setPackList([]);
      setOrderList([]);
      setLoading(true);
    }
    void loadList({ silent: silent || page > 1, forQueue: queue });
    void loadQueueCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, warehouseFilter, qDebounced, page]);

  function switchLane(next: Queue) {
    if (next === queue && !laneSwitching) return;
    setLaneSwitching(true);
    setLoading(true);
    setPackList([]);
    setOrderList([]);
    setSelectedId(null);
    setOrder(null);
    setSession(null);
    setPage(1);
    setQueue(next);
  }

  useEffect(() => {
    if (!selectedId) {
      setOrder(null);
      setSession(null);
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setSession(null);
    setOrder(null);

    if (queue === "unassigned") {
      void consoleApi
        .getOrder(selectedId)
        .then((o) => {
          if (cancelled) return;
          setOrder(o);
          setManualAwb(o.trackingNumber || "");
          setManualCourier(o.courier || "Delhivery");
          setReassignWhId("");
          setReassignReason("");
          setWeightG(suggestedWeightG(o.items));
        })
        .catch((e) => {
          if (!cancelled) toast.error((e as Error).message);
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    const deskPack = packList.find((p) => p.packId === selectedId);
    const orderId = deskPack?.order.id;
    if (!orderId) {
      setDetailLoading(false);
      return () => {
        cancelled = true;
      };
    }

    void Promise.all([
      consoleApi.getOrder(orderId),
      consoleApi
        .getFulfillmentSession(orderId, selectedId)
        .catch(() => null as ApiFulfillmentSession | null),
    ])
      .then(([o, s]) => {
        if (cancelled) return;
        setOrder(o);
        setSession(s);
        const pack = o.packs?.find((p) => p.id === selectedId);
        setManualAwb(pack?.awbCode || o.trackingNumber || "");
        setManualCourier(o.courier || "Delhivery");
        setReassignWhId("");
        setReassignReason("");
        setWeightG(suggestedWeightG(pack?.items ?? deskPack?.items ?? o.items));
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, queue]);

  function selectOrder(id: string) {
    if (id === selectedId) return;
    // Instant feedback before the fetch effect runs
    setSelectedId(id);
    setDetailLoading(true);
    setOrder(null);
    setSession(null);
  }

  const listPreview = useMemo(() => {
    if (!selectedId) return undefined;
    if (queue === "unassigned") {
      return orderList.find((o) => o.id === selectedId);
    }
    const pack = packList.find((p) => p.packId === selectedId);
    if (!pack) return undefined;
    return {
      orderNumber: pack.order.orderNumber,
      shipping: {
        city: pack.order.shippingCity ?? "",
        pincode: pack.order.shippingPincode ?? "",
      },
    };
  }, [selectedId, queue, orderList, packList]);

  async function refreshSelected() {
    if (!selectedId) return;
    if (queue === "unassigned") {
      const o = await consoleApi.getOrder(selectedId);
      setOrder(o);
    } else if (selectedPackId) {
      const deskPack = packList.find((p) => p.packId === selectedPackId);
      const orderId = deskPack?.order.id ?? order?.id;
      if (!orderId) return;
      const [o, s] = await Promise.all([
        consoleApi.getOrder(orderId),
        consoleApi
          .getFulfillmentSession(orderId, selectedPackId)
          .catch(() => null as ApiFulfillmentSession | null),
      ]);
      setOrder(o);
      setSession(s);
    }
    await loadList({ silent: true });
  }

  async function startPick() {
    if (!selected || !selectedPackId) return;
    if (!selected.fulfillmentWarehouseId) {
      toast.info("Assign a fulfillment warehouse before picking");
      return;
    }
    setBusy("start");
    try {
      setSession(await consoleApi.startPick(selected.id, selectedPackId));
      toast.success("Pick started — tap each line");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pickLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    if (!selected.fulfillmentWarehouseId) {
      toast.info("Assign a fulfillment warehouse before picking");
      return;
    }
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pick-${itemId}`);
    try {
      const next = await consoleApi.pickLine(selected.id, selectedPackId, itemId);
      setSession(next);
      await refreshSelected();
      const line = next.lines.find((l) => l.orderItemId === itemId);
      const qty = line?.pickedQty ?? item?.quantity ?? 0;
      const total = item?.quantity ?? qty;
      toast.success(
        item
          ? `Picked ${item.productName} · ${qty}/${total}`
          : `Line picked · ${qty}/${total}`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function unpickLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pick-${itemId}`);
    try {
      const next = await consoleApi.unpickLine(selected.id, selectedPackId, itemId);
      setSession(next);
      toast.success(
        item ? `Unpicked ${item.productName}` : "Line unpicked",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function unpackLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pack-${itemId}`);
    try {
      const next = await consoleApi.unpackLine(selected.id, selectedPackId, itemId);
      setSession(next);
      toast.success(
        item ? `Unpacked ${item.productName}` : "Line unpacked",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function completePick() {
    if (!selected || !session || !selectedPackId) return;
    const exceptionIds = new Set(
      (selected.packs ?? [])
        .filter((p) => p.status === "EXCEPTION" || p.status === "CANCELLED")
        .flatMap((p) => p.items.map((i) => i.id)),
    );
    const stagedIds = new Set(
      (selected.packs ?? [])
        .filter((p) => Boolean(p.failIntentAt))
        .flatMap((p) => p.items.map((i) => i.id)),
    );
    const incomplete = selected.items.filter((item) => {
      if (exceptionIds.has(item.id) || stagedIds.has(item.id)) return false;
      const line = session.lines.find((l) => l.orderItemId === item.id);
      return !line || line.pickedQty < item.quantity;
    });
    if (incomplete.length > 0) {
      toast.info(
        `Pick or stage Can’t pick for ${incomplete.length} open line${incomplete.length === 1 ? "" : "s"} before completing`,
      );
      return;
    }
    const stagedCount = (selected.packs ?? []).filter((p) =>
      Boolean(p.failIntentAt),
    ).length;
    setBusy("complete");
    try {
      const nextSession = await consoleApi.completePick(selected.id, selectedPackId!);
      setSession(nextSession);
      const o = await consoleApi.getOrder(selected.id);
      setOrder(o);
      skipLaneUiRef.current = true;
      setQueue("packing");
      toast.success(
        stagedCount > 0
          ? `Pick complete · ${stagedCount} pack${stagedCount === 1 ? "" : "s"} failed & refunded`
          : "Pick complete — pack next",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function startPack() {
    if (!selected || !selectedPackId) return;
    setBusy("start");
    try {
      setSession(await consoleApi.startPack(selected.id, selectedPackId));
      toast.success("Pack started — tap each line");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function packLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pack-${itemId}`);
    try {
      const next = await consoleApi.packLine(selected.id, selectedPackId, itemId);
      setSession(next);
      const line = next.lines.find((l) => l.orderItemId === itemId);
      const qty = line?.packedQty ?? item?.quantity ?? 0;
      const total = line?.pickedQty ?? item?.quantity ?? qty;
      toast.success(
        item
          ? `Packed ${item.productName} · ${qty}/${total}`
          : `Line packed · ${qty}/${total}`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function completePack() {
    if (!selected || !session || !selectedPackId) return;
    const exceptionIds = new Set(
      (selected.packs ?? [])
        .filter((p) => p.status === "EXCEPTION" || p.status === "CANCELLED")
        .flatMap((p) => p.items.map((i) => i.id)),
    );
    const blockedUnpicked = selected.items.filter((item) => {
      const line = session.lines.find((l) => l.orderItemId === item.id);
      const picked = line?.pickedQty ?? 0;
      return picked < 1 && !exceptionIds.has(item.id);
    });
    if (blockedUnpicked.length > 0) {
      toast.info(
        `Fail packs for ${blockedUnpicked.length} unpicked line${blockedUnpicked.length === 1 ? "" : "s"} before completing pack`,
      );
      return;
    }
    const allowIncomplete = (selected.packs ?? []).some(
      (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
    );
    setBusy("complete");
    try {
      setSession(
        await consoleApi.completePack(selected.id, selectedPackId!, {
          allowIncomplete,
        }),
      );
      const o = await consoleApi.getOrder(selected.id);
      setOrder(o);
      skipLaneUiRef.current = true;
      setQueue("waybill");
      toast.success("Packed — weigh and print label");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function openFailPack(
    packId: string,
    packLabel: string,
    itemName?: string,
    mode: "stage" | "commit" = "commit",
  ) {
    if (!selected) return;
    const pack = (selected.packs ?? []).find((p) => p.id === packId);
    const lines = (pack?.items ?? []).map((i) => ({
      orderItemId: i.id,
      productName: i.productName,
      size: i.size,
      quantity: i.quantity,
      imageUrl: i.imageUrl,
    }));
    if (lines.length === 0) {
      toast.info("Pack has no lines");
      return;
    }
    setFailDialog({ packId, packLabel, itemName, mode, lines });
  }

  async function submitFailPack(reason: FailPackReason) {
    if (!selected || !failDialog) return;
    setBusy(`fail-${failDialog.packId}`);
    try {
      if (failDialog.mode === "stage") {
        const res = await consoleApi.stageFailIntent(
          selected.id,
          failDialog.packId,
          {
            reason: formatFailPackReason(reason),
            restock: reason.restock,
          },
        );
        await refreshSelected();
        toast.success(
          `${res.packLabel} staged — refund on Complete pick`,
        );
      } else {
        const res = await consoleApi.failPack(selected.id, failDialog.packId, {
          reason: formatFailPackReason(reason),
          restock: reason.restock,
        });
        setFailDialog(null);
        setQueue("failed");
        setPage(1);
        await loadList({ silent: true, forQueue: "failed", pageOverride: 1 });
        void loadQueueCounts();
        toast.success(
          `${res.packLabel} failed · restocked · refund ${res.refundTicketNumber}`,
        );
      }
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setBusy(null);
    }
  }

  async function clearFailIntent(packId: string) {
    if (!selected) return;
    setBusy(`fail-${packId}`);
    try {
      const res = await consoleApi.clearFailIntent(selected.id, packId);
      await refreshSelected();
      toast.success(`${res.packLabel} can be picked again`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function cantFulfillLine(itemId: string) {
    if (!selected) return;
    const item = selected.items.find((i) => i.id === itemId);
    const pack =
      (selected.packs ?? []).find((p) =>
        p.items.some((i) => i.id === itemId),
      ) || null;
    if (!pack) {
      toast.info(
        "No fulfillment pack for this line — assign warehouse / refresh order",
      );
      return;
    }
    if (pack.status === "EXCEPTION" || pack.status === "CANCELLED") {
      toast.info(`${pack.label} already failed`);
      return;
    }
    const mode =
      deskStep === "to_pick" || session?.phase === "PICKING"
        ? "stage"
        : "commit";
    openFailPack(
      pack.id,
      pack.label || `Pack ${pack.sequence}`,
      item?.productName,
      mode,
    );
  }

  async function generateWaybill(packId?: string) {
    if (!selected) return;
    const g = Number(weightG);
    const targetPackId = packId ?? selectedPackId ?? undefined;
    const packs = selected.packs ?? [];
    const targetPack = targetPackId
      ? packs.find((p) => p.id === targetPackId)
      : packs[0];
    const alreadyHasAwb = Boolean(targetPack?.awbCode);
    if (!alreadyHasAwb && (!Number.isFinite(g) || g < 50)) {
      toast.info("Enter parcel weight in grams (min 50g)");
      return;
    }
    setBusy(targetPackId ? `waybill-${targetPackId}` : "waybill");
    try {
      if (!alreadyHasAwb) {
        await consoleApi.generateWaybill(selected.id, {
          weightG: g,
          lengthCm: Number(lenCm) || undefined,
          widthCm: Number(widCm) || undefined,
          heightCm: Number(htCm) || undefined,
          packId: targetPackId,
        });
        // Stay on Label — do not switch train. Ready for pickup starts sim.
        await refreshSelected();
        void loadQueueCounts();
        toast.success(
          targetPack
            ? `Waybill ready · ${targetPack.label} — go to Handoff for pickup`
            : "Waybill ready — go to Handoff for pickup",
        );
      }
      await consoleApi.printShippingLabel(selected.id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function readyPickup() {
    if (!selected) return;
    setBusy("pickup");
    try {
      const res = await consoleApi.readyForPickup(selected.id, {
        packId: selectedPack?.id,
      });
      await refreshSelected();
      skipLaneUiRef.current = true;
      if (res.simulation?.started) {
        toast.success("Pickup simulated — scans run for ~5 minutes");
        setQueue("ready");
      } else {
        toast.success(
          res.pickupExternalId
            ? `Pickup scheduled · ${res.pickupExternalId}`
            : "Pickup scheduled",
        );
        setQueue("ready");
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function cancelPickup() {
    if (!selected) return;
    setBusy("cancel-pickup");
    try {
      await consoleApi.cancelPickup(selected.id, {
        packId: selectedPack?.id,
      });
      await refreshSelected();
      toast.success("Pickup cancelled");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveManualAwb() {
    if (!selected || !manualAwb.trim()) return;
    setBusy("manual");
    try {
      await consoleApi.updateOrder(selected.id, {
        trackingNumber: manualAwb.trim(),
        courier: manualCourier,
        status: selected.status === "CONFIRMED" ? "PACKED" : undefined,
      });
      await refreshSelected();
      toast.success("AWB saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function reassign() {
    if (!selected || !reassignWhId) return;
    if (reassignReason.trim().length < 3) {
      toast.info("Enter a reassignment reason (min 3 characters)");
      return;
    }
    setBusy("wh");
    try {
      await consoleApi.assignOrderWarehouse(
        selected.id,
        reassignWhId,
        reassignReason.trim(),
      );
      setReassignWhId("");
      setReassignReason("");
      await refreshSelected();
      toast.success("Warehouse reassigned");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function copyAwb(awb: string) {
    try {
      await navigator.clipboard.writeText(awb);
      toast.success("AWB copied — share with the customer");
    } catch {
      toast.error("Could not copy");
    }
  }

  const deskStep = useMemo(() => {
    // Train lane controls which panel is shown — do NOT follow pack status.
    // generateWaybill sets LABELLED, which used to yank the UI into Handoff
    // before Ready for pickup (and before the simulator starts).
    if (queue === "unassigned") return "unassigned";
    return queue;
  }, [queue]);

  const displayAwb =
    selectedPack?.awbCode ?? order?.trackingNumber ?? null;

  const scans = selected?.scans || selected?.shipment?.scans || [];

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Warehouse desk"
        title="Pick & Pack"
        description="Work one pack at a time — BLR and KLM packs on the same order move independently. Pick → pack → weigh & label → hand off per warehouse."
      />

      <div className="console-toolbar">
        <div className="console-toolbar-actions">
          <ListSearch
            value={q}
            onChange={setQ}
            placeholder="Search order # or name…"
            className="min-w-[14rem]"
          />
          <ListSelect
            value={warehouseFilter}
            onChange={setWarehouseFilter}
            options={[
              { value: "ALL", label: "All warehouses" },
              ...warehouses.map((w) => ({ value: w.id, label: w.code })),
            ]}
          />
        </div>
        {(simPickup || simAfterPickup) && shippingProvider === "delhivery" ? (
          <Link href="/shipping/sim" className="text-xs text-terracotta hover:underline">
            Delivery simulator
          </Link>
        ) : null}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
        {PIPELINE.map((step) => {
          const active = queue === step.id;
          const busyTab = active && laneSwitching;
          const failedStep = step.id === "failed";
          return (
            <button
              key={step.id}
              type="button"
              disabled={laneSwitching && !active}
              aria-busy={busyTab || undefined}
              onClick={() => switchLane(step.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? failedStep
                    ? "border-[var(--danger)] bg-[var(--danger)]/[0.06]"
                    : "border-terracotta bg-terracotta/[0.06]"
                  : "border-line bg-white hover:border-ink/25 disabled:opacity-50"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold">
                  {step.label}
                  {typeof queueCounts[step.id] === "number" ? (
                    <span className="ml-1 tabular-nums text-muted">
                      ({queueCounts[step.id]})
                    </span>
                  ) : null}
                </p>
                {busyTab ? <Spinner size="sm" /> : null}
              </span>
              <p className="mt-0.5 text-[10px] text-muted">
                {busyTab ? "Switching…" : step.hint}
              </p>
            </button>
          );
        })}
        {(() => {
          const active = queue === "unassigned";
          const busyTab = active && laneSwitching;
          return (
            <button
              type="button"
              disabled={laneSwitching && !active}
              aria-busy={busyTab || undefined}
              onClick={() => switchLane("unassigned")}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? "border-terracotta bg-terracotta/[0.06]"
                  : "border-line bg-white hover:border-ink/25 disabled:opacity-50"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold">
                  Needs warehouse
                  {typeof queueCounts.unassigned === "number" ? (
                    <span className="ml-1 tabular-nums text-muted">
                      ({queueCounts.unassigned})
                    </span>
                  ) : null}
                </p>
                {busyTab ? <Spinner size="sm" /> : null}
              </span>
              <p className="mt-0.5 text-[10px] text-muted">
                {busyTab ? "Switching…" : "Assign before pick"}
              </p>
            </button>
          );
        })()}
      </div>

      <div className="console-split console-split--action-wide">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={6} />
          ) : (
            <ul className="divide-y divide-line">
              {isPackLane
                ? packList.map((p) => {
                    const qty = p.items.reduce((n, i) => n + i.quantity, 0);
                    const isActive = p.packId === selectedId;
                    const isLoadingRow = isActive && detailLoading;
                    return (
                      <li key={p.packId}>
                        <button
                          type="button"
                          onClick={() => selectOrder(p.packId)}
                          aria-current={isActive ? "true" : undefined}
                          aria-busy={isLoadingRow || undefined}
                          className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors ${
                            isActive
                              ? "bg-[rgba(148,163,184,0.14)] ring-inset ring-1 ring-terracotta/20"
                              : "hover:bg-cream/40"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium leading-snug">
                              {p.order.orderNumber}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                              {p.label} · {p.warehouse.code}
                              {" · "}
                              {p.order.shippingCity} {p.order.shippingPincode}
                              {" · "}
                              {qty} {qty === 1 ? "item" : "items"}
                            </span>
                            <span className="mt-1.5 inline-flex">
                              {isLoadingRow ? (
                                <Spinner size="sm" />
                              ) : (
                                <SoftBadge>{p.status}</SoftBadge>
                              )}
                            </span>
                          </span>
                          <OrderLineThumbs items={p.items} />
                        </button>
                      </li>
                    );
                  })
                : orderList.map((o) => {
                    const qty = o.items.reduce((n, i) => n + i.quantity, 0);
                    const isActive = o.id === selectedId;
                    const isLoadingRow = isActive && detailLoading;
                    const wh = o.fulfillmentWarehouse;
                    const packCount = o.packs?.length ?? 0;
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => selectOrder(o.id)}
                          aria-current={isActive ? "true" : undefined}
                          aria-busy={isLoadingRow || undefined}
                          className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors ${
                            isActive
                              ? "bg-[rgba(148,163,184,0.14)] ring-inset ring-1 ring-terracotta/20"
                              : "hover:bg-cream/40"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium leading-snug">
                              {o.orderNumber}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                              {wh ? (
                                <>
                                  {wh.code} · {wh.city} {wh.pincode}
                                </>
                              ) : (
                                <span className="text-terracotta">No warehouse</span>
                              )}
                              {" · "}
                              {qty} {qty === 1 ? "item" : "items"}
                              {packCount > 1 ? ` · ${packCount} packs` : ""}
                            </span>
                            <span className="mt-1.5 inline-flex">
                              {isLoadingRow ? (
                                <Spinner size="sm" />
                              ) : (
                                <StatusBadge
                                  status={o.status}
                                  label={
                                    STATUS_LABEL[o.status as OrderStatus] ||
                                    o.status
                                  }
                                />
                              )}
                            </span>
                          </span>
                          <OrderLineThumbs items={o.items} />
                        </button>
                      </li>
                    );
                  })}
              {(isPackLane ? packList : orderList).length === 0 ? (
                <li className="px-4 py-10 text-center text-sm text-muted">
                  Nothing in this stage.
                </li>
              ) : null}
            </ul>
          )}
          {!loading && listTotal > 0 ? (
            <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
              <p className="text-[11px] text-muted">
                {listTotal} {isPackLane ? "pack" : "order"}
                {listTotal === 1 ? "" : "s"} · page {page}/{pageCount}
              </p>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page <= 1 || laneSwitching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= pageCount || laneSwitching}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </Panel>

        <div className="space-y-4">
          {detailLoading ? (
            <Panel>
              <div className="mb-4 border-b border-line pb-3">
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Loading {isPackLane ? "pack" : "order"}
                </p>
                <h2 className="mt-1 text-sm font-semibold">
                  {listPreview?.orderNumber || "…"}
                </h2>
                {listPreview ? (
                  <p className="mt-1 text-xs text-muted">
                    {listPreview.shipping.city} {listPreview.shipping.pincode}
                  </p>
                ) : null}
              </div>
              <FormSkeleton rows={5} />
            </Panel>
          ) : !selected ? (
            <Panel>
              <p className="text-sm text-muted">
                {laneSwitching ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner size="sm" /> Switching lane…
                  </span>
                ) : (
                  <>
                    Select a {isPackLane ? "pack" : "order"} from the left. Work
                    it through pick → pack → label → handoff.
                  </>
                )}
              </p>
            </Panel>
          ) : (
            <>
              <Panel className="relative z-30">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted">
                      Now working · step{" "}
                      {PIPELINE.find((p) => p.id === deskStep)?.label || deskStep}
                    </p>
                    <h2 className="mt-1 text-sm font-semibold">
                      {selected.orderNumber}
                      {selectedPack ? ` · ${selectedPack.label}` : ""}
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      {selected.shipping.name} · {selected.shipping.line1},{" "}
                      {selected.shipping.city} {selected.shipping.pincode}
                    </p>
                  </div>
                  <Link
                    href={`/orders/${selected.id}`}
                    className="text-xs text-terracotta hover:underline"
                  >
                    Full order
                  </Link>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <SoftBadge>
                    {selectedPack?.warehouse?.code ||
                      selected.fulfillmentWarehouse?.code ||
                      "No warehouse"}
                  </SoftBadge>
                  <span className="text-[11px] text-muted">
                    {formatINR(selected.totalPaise / 100)} ·{" "}
                    {formatDate(selected.createdAt)}
                  </span>
                </div>

                {displayAwb ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <p className="font-mono text-sm">{displayAwb}</p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void copyAwb(displayAwb)}
                    >
                      Copy AWB
                    </Button>
                    <a
                      href={
                        selected.trackingUrl ||
                        delhiveryPublicTrackUrl(displayAwb)
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-terracotta hover:underline"
                    >
                      Delhivery track
                    </a>
                  </div>
                ) : null}

                <label className="mt-4 block">
                  <FieldLabel info="Must match Delhivery pickup location for this warehouse. Required before pick.">
                    Fulfillment warehouse
                  </FieldLabel>
                  <ListSelect
                    className="w-full"
                    value={reassignWhId || selected.fulfillmentWarehouseId || ""}
                    onChange={setReassignWhId}
                    options={[
                      { value: "", label: "Select warehouse…" },
                      ...warehouses.map((w) => ({
                        value: w.id,
                        label: `${w.code} — ${w.name}`,
                      })),
                    ]}
                  />
                  {!selected.fulfillmentWarehouseId ? (
                    <p className="mt-1.5 text-[11px] text-terracotta">
                      No warehouse on this order — assign one before picking.
                    </p>
                  ) : null}
                </label>
                {reassignWhId &&
                reassignWhId !== (selected.fulfillmentWarehouseId || "") ? (
                  <div className="mt-2 space-y-2">
                    <input
                      className="field"
                      placeholder="Reason for reassignment (required)"
                      value={reassignReason}
                      onChange={(e) => setReassignReason(e.target.value)}
                    />
                    <Button
                      size="sm"
                      loading={busy === "wh"}
                      onClick={() => void reassign()}
                    >
                      Confirm reassign
                    </Button>
                  </div>
                ) : null}
              </Panel>

              <div key={deskStep} className="desk-step-enter space-y-4">
              {deskStep === "to_pick" ? (
                <GuidedLinesPanel
                  title="Pick from shelf"
                  order={selected}
                  session={session?.phase === "PICKING" ? session : null}
                  phase="PICKING"
                  busy={busy}
                  blocked={!selected.fulfillmentWarehouseId}
                  blockedReason="Select and confirm a fulfillment warehouse above, then start picking."
                  onStart={() => void startPick()}
                  onLine={(id) => void pickLine(id)}
                  onComplete={() => void completePick()}
                  onUnpickLine={(id) => void unpickLine(id)}
                  onCantFulfillLine={(id) => void cantFulfillLine(id)}
                  onClearFailIntent={(id) => void clearFailIntent(id)}
                />
              ) : null}

              {deskStep === "packing" ? (
                <GuidedLinesPanel
                  title="Pack into parcel"
                  order={selected}
                  session={session?.phase === "PACKING" ? session : null}
                  phase="PACKING"
                  busy={busy}
                  blocked={!selected.fulfillmentWarehouseId}
                  blockedReason="Assign a fulfillment warehouse before packing."
                  onStart={() => void startPack()}
                  onLine={(id) => void packLine(id)}
                  onComplete={() => void completePack()}
                  onUnpackLine={(id) => void unpackLine(id)}
                  onCantFulfillLine={(id) => void cantFulfillLine(id)}
                />
              ) : null}

              {deskStep === "waybill" ? (
                <Panel>
                  <h2 className="text-sm font-semibold">Weigh & print label</h2>
                  <p className="mt-1 text-xs text-muted">
                    Delhivery needs parcel weight in grams on the waybill
                    (pickup itself only needs package count). Measure the packed
                    box, then generate the label for this pack.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label>
                      <span className="field-label">Weight (g)</span>
                      <input
                        className="field"
                        inputMode="numeric"
                        value={weightG}
                        onChange={(e) => setWeightG(e.target.value)}
                      />
                    </label>
                    <label>
                      <span className="field-label">L (cm)</span>
                      <input
                        className="field"
                        inputMode="numeric"
                        value={lenCm}
                        onChange={(e) => setLenCm(e.target.value)}
                      />
                    </label>
                    <label>
                      <span className="field-label">W (cm)</span>
                      <input
                        className="field"
                        inputMode="numeric"
                        value={widCm}
                        onChange={(e) => setWidCm(e.target.value)}
                      />
                    </label>
                    <label>
                      <span className="field-label">H (cm)</span>
                      <input
                        className="field"
                        inputMode="numeric"
                        value={htCm}
                        onChange={(e) => setHtCm(e.target.value)}
                      />
                    </label>
                  </div>
                  {(selected.packs?.length ?? 0) > 0 ? (
                    <ul className="mt-3 space-y-2 text-xs">
                      {selected.packs!.map((p) => {
                        const failed =
                          p.status === "EXCEPTION" || p.status === "CANCELLED";
                        const noteSubject = p.exceptionNote
                          ? p.exceptionNote.split(/\s+[—–-]\s+/)[0]?.trim() ||
                            p.exceptionNote
                          : null;
                        return (
                          <li
                            key={p.id}
                            className={`flex flex-wrap items-center justify-between gap-2 border px-3 py-2 ${
                              failed
                                ? "border-[var(--danger)]/35 bg-[var(--danger-soft)]"
                                : "border-line"
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-medium ${
                                    failed ? "text-[var(--danger)]" : ""
                                  }`}
                                >
                                  {p.label}
                                </span>
                                <span className="text-muted">
                                  · {p.warehouse.code} · {p.items.length} line
                                  {p.items.length === 1 ? "" : "s"}
                                  {p.estimatedDays
                                    ? ` · ~${p.estimatedDays}d`
                                    : ""}
                                </span>
                                {failed ? (
                                  <SoftBadge tone="danger">Failed</SoftBadge>
                                ) : null}
                              </span>
                              {failed && noteSubject ? (
                                <span
                                  className="mt-1 block truncate text-[11px] text-[var(--danger)]"
                                  title={p.exceptionNote ?? undefined}
                                >
                                  {noteSubject}
                                </span>
                              ) : null}
                              {p.awbCode ? (
                                <span className="mt-0.5 block font-mono text-[11px]">
                                  {p.awbCode}
                                </span>
                              ) : null}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {!failed &&
                              p.status !== "SHIPPED" &&
                              p.status !== "DELIVERED" ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  loading={busy === `fail-${p.id}`}
                                  onClick={() =>
                                    openFailPack(p.id, p.label)
                                  }
                                >
                                  Can&apos;t deliver
                                </Button>
                              ) : null}
                              {!failed ? (
                                <Button
                                  size="sm"
                                  loading={busy === `waybill-${p.id}`}
                                  disabled={!p.warehouse.id}
                                  onClick={() => void generateWaybill(p.id)}
                                >
                                  {p.awbCode
                                    ? "Print label"
                                    : "Generate waybill"}
                                </Button>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                  {displayAwb ? (
                    <p className="mt-3 text-[11px] text-muted">
                      Waybill ready — open{" "}
                      <button
                        type="button"
                        className="text-terracotta hover:underline"
                        onClick={() => {
                          skipLaneUiRef.current = true;
                          setQueue("ready");
                        }}
                      >
                        4 · Handoff
                      </button>{" "}
                      to schedule pickup
                      {simPickup || simAfterPickup
                        ? " / start the simulator"
                        : ""}
                      .
                    </p>
                  ) : null}
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                      Manual AWB
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <input
                        className="field"
                        placeholder="AWB"
                        value={manualAwb}
                        onChange={(e) => setManualAwb(e.target.value)}
                      />
                      <input
                        className="field"
                        placeholder="Courier"
                        value={manualCourier}
                        onChange={(e) => setManualCourier(e.target.value)}
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2"
                      loading={busy === "manual"}
                      onClick={() => void saveManualAwb()}
                    >
                      Save AWB
                    </Button>
                  </div>
                </Panel>
              ) : null}

              {deskStep === "ready" || deskStep === "out" ? (
                <Panel>
                  <h2 className="text-sm font-semibold">
                    {deskStep === "ready" ? "Ready for courier" : "In transit"}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Share the AWB with the customer. Schedule pickup to hand the
                    parcel to Delhivery
                    {simPickup || simAfterPickup
                      ? " (starts the local delivery simulator)"
                      : ""}
                    .
                  </p>
                  {displayAwb ? (
                    <p className="mt-2 font-mono text-sm">{displayAwb}</p>
                  ) : null}
                  {deskStep === "ready" ? (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Button
                        size="sm"
                        loading={busy === "pickup"}
                        disabled={
                          !displayAwb ||
                          Boolean(
                            selectedPack?.shipment?.pickupScheduledAt ||
                              selected.shipment?.pickupScheduledAt,
                          )
                        }
                        onClick={() => void readyPickup()}
                      >
                        {selectedPack?.shipment?.pickupScheduledAt ||
                        selected.shipment?.pickupScheduledAt
                          ? "Pickup scheduled"
                          : "Ready for pickup"}
                      </Button>
                      {(selectedPack?.shipment?.pickupScheduledAt ||
                        selected.shipment?.pickupScheduledAt) &&
                      !(
                        selectedPack?.shipment?.status === "SHIPPED" ||
                        selected.shipment?.status === "SHIPPED"
                      ) ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === "cancel-pickup"}
                          onClick={() => void cancelPickup()}
                        >
                          Cancel pickup
                        </Button>
                      ) : null}
                      {(simPickup || simAfterPickup) && displayAwb ? (
                        <Link
                          href={`/shipping/sim?orderId=${selected.id}`}
                          className="text-xs text-terracotta hover:underline"
                        >
                          Watch simulator
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                  {scans.length ? (
                    <ol className="mt-3 space-y-2 text-[12px]">
                      {scans.map((s, i) => (
                        <li
                          key={`${scanAt(s)}-${i}`}
                          className="border-b border-line/60 pb-2"
                        >
                          <span className="font-medium">{s.status}</span>
                          {s.location ? ` · ${s.location}` : ""}
                          <span className="text-muted">
                            {" "}
                            · {formatDate(scanAt(s))}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-3 text-xs text-muted">
                      No scans yet
                      {deskStep === "ready"
                        ? " — click Ready for pickup to schedule courier / start sim."
                        : "."}
                    </p>
                  )}
                </Panel>
              ) : null}
              </div>
            </>
          )}
        </div>
      </div>
      {failDialog ? (
        <FailPackReasonDialog
          packLabel={failDialog.packLabel}
          itemName={failDialog.itemName}
          lines={failDialog.lines}
          mode={failDialog.mode}
          busy={busy === `fail-${failDialog.packId}`}
          onCancel={() => {
            if (busy?.startsWith("fail-")) return;
            setFailDialog(null);
          }}
          onConfirm={(reason) => submitFailPack(reason)}
        />
      ) : null}
    </RequireRole>
  );
}
