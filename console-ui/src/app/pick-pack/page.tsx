"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { OrderLineThumbs } from "@/components/order-line-thumbs";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  SoftBadge,
  Spinner,
  StatusBadge,
  Tabs,
} from "@/components/ui-kit";
import { CircleLoader, SectionLoader, BrandLoader } from "@/components/loader";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { ListSearch, ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiDeskPack,
  type ApiFulfillmentSession,
  type ApiOrder,
  type ApiWarehouse,
} from "@/lib/api";
import { orderDetailPath, pickPackHref, ROUTES, shippingHref } from "@/lib/routes";
import { usePollingResource } from "@/hooks/use-polling-resource";
import {
  DEFAULT_PACKAGE_TYPE,
  PACKAGE_TYPES,
  resolvePackageType,
  type PackageTypeId,
} from "@/lib/package-types";
import { GuidedLinesPanel } from "./guided-lines-panel";
import {
  FailPackReasonDialog,
  formatFailPackReason,
  type FailPackReason,
} from "./fail-pack-reason-dialog";
import {
  ShortPickDialog,
  type ShortPickReason,
} from "./short-pick-dialog";
import {
  OrderStatus,
  STATUS_LABEL,
  packStatusLabel,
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
  { id: "to_pick", label: "Pick", hint: "Confirm, then pick" },
  { id: "packing", label: "Pack", hint: "In packing" },
  { id: "waybill", label: "Label", hint: "Weigh & AWB" },
  { id: "ready", label: "Handoff", hint: "Awaiting courier" },
  { id: "out", label: "In transit", hint: "SHIPPED only" },
  { id: "failed", label: "Exceptions", hint: "Failed packs" },
];

const CANCEL_HOLD_COPY =
  "Customer requested cancellation — do not pick, pack, or label. Leave this for Support to confirm.";

const QUEUE_SET = new Set<string>([
  "to_pick",
  "packing",
  "waybill",
  "ready",
  "out",
  "failed",
  "unassigned",
]);

function suggestedWeightG(
  items: { quantity: number; failedQty?: number }[],
) {
  const qty = items.reduce(
    (n, i) => n + Math.max(0, i.quantity - (i.failedQty ?? 0)),
    0,
  );
  return String(Math.max(250, qty * 250));
}

function shippableQty(item: { quantity: number; failedQty?: number }) {
  return Math.max(0, item.quantity - (item.failedQty ?? 0));
}

function scanAt(s: { at?: string; scannedAt?: string }) {
  return s.at || s.scannedAt || "";
}

function PickPackInner() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkApplied = useRef(false);
  const pendingDeepLink = useRef<{
    orderId: string | null;
    packId: string | null;
  } | null>(null);
  const deepLinkedOrderIdRef = useRef<string | null>(null);
  const workGenRef = useRef(0);
  const selectedPackIdRef = useRef<string | null>(null);
  const autoAssignedWh = useRef<string | null>(null);

  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseFilter, setWarehouseFilter] = useState<string>("ALL");
  const [queue, setQueue] = useState<Queue>(() => {
    const stage = searchParams.get("stage");
    return stage && QUEUE_SET.has(stage) ? (stage as Queue) : "to_pick";
  });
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
  const [invoicePaperBusy, setInvoicePaperBusy] = useState<
    "a4" | "thermal" | null
  >(null);
  const [manualAwb, setManualAwb] = useState("");
  const [manualCourier, setManualCourier] = useState("Delhivery");
  const [reassignWhId, setReassignWhId] = useState("");
  const [reassignReason, setReassignReason] = useState("");
  const [shippingProvider, setShippingProvider] = useState<string | null>(null);
  const [simAfterPickup, setSimAfterPickup] = useState(false);
  const [simPickup, setSimPickup] = useState(false);
  const [weightG, setWeightG] = useState("500");
  const [lenCm, setLenCm] = useState("30");
  const [widCm, setWidCm] = useState("40");
  const [htCm, setHtCm] = useState("1");
  const [packageType, setPackageType] = useState<PackageTypeId>(DEFAULT_PACKAGE_TYPE);
  const [packageCustom, setPackageCustom] = useState("");
  const [customPlastic, setCustomPlastic] = useState(false);
  const [packageTypes, setPackageTypes] = useState(PACKAGE_TYPES);
  const [laneAdvance, setLaneAdvance] = useState<string | null>(null);
  const laneAdvanceTargetRef = useRef<Queue | null>(null);
  const laneAdvanceRef = useRef<string | null>(null);
  laneAdvanceRef.current = laneAdvance;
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
  const [shortPickDialog, setShortPickDialog] = useState<{
    packId: string;
    packLabel: string;
    line: {
      orderItemId: string;
      productName: string;
      size: string;
      quantity: number;
      failedQty?: number;
      imageUrl?: string | null;
    };
    maxQty: number;
    defaultQty: number;
  } | null>(null);
  const [laneSwitching, setLaneSwitching] = useState(false);
  const [page, setPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const [queueCounts, setQueueCounts] = useState<Partial<Record<Queue, number>>>(
    {},
  );
  const [confirmBusy, setConfirmBusy] = useState(false);
  const pageSize = 20;
  const listReqRef = useRef(0);
  const skipLaneUiRef = useRef(false);
  const loadedDetailIdRef = useRef<string | null>(null);

  const isPackLane = queue !== "unassigned";
  const selectedPackId = isPackLane ? selectedId : null;
  selectedPackIdRef.current = selectedPackId;
  const pageCount = Math.max(1, Math.ceil(listTotal / pageSize));

  function isCurrentWork(packId: string | null, gen: number) {
    return (
      gen === workGenRef.current &&
      packId != null &&
      packId === selectedPackIdRef.current
    );
  }

  function applySession(
    next: ApiFulfillmentSession | null,
    packId: string | null,
    gen: number,
  ) {
    if (!isCurrentWork(packId, gen)) return false;
    const nextPackId = next?.packId || next?.pack?.id;
    if (nextPackId && packId && nextPackId !== packId) return false;
    setSession(next);
    return true;
  }

  const selectedPack = useMemo(() => {
    if (!order || !selectedPackId) return null;
    return order.packs?.find((p) => p.id === selectedPackId) ?? null;
  }, [order, selectedPackId]);

  const deskSession = useMemo(() => {
    if (!session || !selectedPackId) return null;
    const sessionPackId = session.packId || session.pack?.id;
    if (sessionPackId && sessionPackId !== selectedPackId) return null;
    return session;
  }, [session, selectedPackId]);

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
  const cancelHold =
    selected?.status === "CANCEL_REQUESTED" ||
    selected?.status === "CANCELLED";

  // Capture deep-link once
  useEffect(() => {
    if (deepLinkApplied.current) return;
    const orderId = searchParams.get("order");
    const packId = searchParams.get("pack");
    if (!orderId && !packId) {
      deepLinkApplied.current = true;
      return;
    }
    pendingDeepLink.current = { orderId, packId };
  }, [searchParams]);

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
      if (req === listReqRef.current) {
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
        if (m.packageTypes?.length) {
          setPackageTypes(
            m.packageTypes.map((t) => ({
              id: t.id as PackageTypeId,
              label: t.label,
              kind: t.kind === "plastic" ? "plastic" : "box",
              lengthCm: t.lengthCm,
              widthCm: t.widthCm,
              heightCm: t.heightCm,
            })),
          );
        }
      })
      .catch(() => setShippingProvider(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPage(1);
  }, [queue, warehouseFilter, qDebounced]);

  useEffect(() => {
    const silent =
      skipLaneUiRef.current || Boolean(laneAdvanceRef.current);
    skipLaneUiRef.current = false;
    if (!silent && page === 1) {
      setLaneSwitching(true);
      setLoading(true);
      // Keep previous list under overlay — do not blank to []
    }
    void loadList({ silent: silent || page > 1, forQueue: queue });
    void loadQueueCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, warehouseFilter, qDebounced, page]);

  usePollingResource(
    async () => {
      const oid = order?.id;
      await Promise.all([
        loadList({ silent: true, forQueue: queue }),
        loadQueueCounts(),
        oid
          ? consoleApi
              .getOrder(oid)
              .then((o) => setOrder(o))
              .catch(() => undefined)
          : Promise.resolve(),
      ]);
    },
    { intervalMs: 12_000, immediate: false },
  );

  // Apply order/pack deep-link after the desk list is ready
  useEffect(() => {
    if (deepLinkApplied.current || loading) return;
    const pending = pendingDeepLink.current;
    if (!pending) {
      deepLinkApplied.current = true;
      return;
    }

    let cancelled = false;

    async function apply() {
      const { orderId, packId } = pending!;
      try {
        if (packId) {
          const inList = packList.some((p) => p.packId === packId);
          if (inList || !orderId) {
            setSelectedId(packId);
          } else {
            const o = await consoleApi.getOrder(orderId);
            if (cancelled) return;
            deepLinkedOrderIdRef.current = o.id;
            setOrder(o);
            setSelectedId(packId);
          }
        } else if (orderId) {
          if (queue === "unassigned") {
            const hit = orderList.find((o) => o.id === orderId);
            if (hit) setSelectedId(orderId);
            else {
              const o = await consoleApi.getOrder(orderId);
              if (cancelled) return;
              deepLinkedOrderIdRef.current = o.id;
              setOrder(o);
              setSelectedId(orderId);
            }
          } else {
            const hit = packList.find((p) => p.order.id === orderId);
            if (hit) {
              setSelectedId(hit.packId);
            } else {
              const o = await consoleApi.getOrder(orderId);
              if (cancelled) return;
              const firstPack = o.packs?.[0];
              deepLinkedOrderIdRef.current = o.id;
              setOrder(o);
              if (firstPack) setSelectedId(firstPack.id);
            }
          }
        }
      } catch (e) {
        if (!cancelled) toast.error((e as Error).message);
      } finally {
        if (!cancelled) {
          deepLinkApplied.current = true;
          pendingDeepLink.current = null;
        }
      }
    }

    void apply();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, packList, orderList, queue]);

  const [nextLaneHint, setNextLaneHint] = useState<{
    stage: Queue;
    label: string;
  } | null>(null);

  function applyPackagePreset(id: PackageTypeId, custom?: string | null) {
    const t = resolvePackageType(id, packageTypes);
    setPackageType(t.id as PackageTypeId);
    if (t.id === "CUSTOM") {
      setPackageCustom(custom ?? "");
      return;
    }
    setPackageCustom("");
    setCustomPlastic(t.kind === "plastic");
    if (t.lengthCm != null) setLenCm(String(t.lengthCm));
    if (t.widthCm != null) setWidCm(String(t.widthCm));
    if (t.heightCm != null) setHtCm(String(t.heightCm));
  }

  function beginLaneAdvance(message: string, target: Queue) {
    laneAdvanceTargetRef.current = target;
    setLaneAdvance(message);
  }

  function clearLaneAdvance() {
    laneAdvanceTargetRef.current = null;
    setLaneAdvance(null);
  }

  function switchLane(next: Queue) {
    if (laneAdvanceRef.current) return;
    if (next === queue && !laneSwitching) return;
    skipLaneUiRef.current = false;
    setLaneSwitching(true);
    setLoading(true);
    setSelectedId(null);
    setOrder(null);
    setSession(null);
    workGenRef.current += 1;
    setNextLaneHint(null);
    deepLinkedOrderIdRef.current = null;
    setPage(1);
    setQueue(next);
    router.replace(pickPackHref({ stage: next }), { scroll: false });
  }

  function advanceToLane(
    next: Queue,
    packId: string,
    orderId: string,
    message?: string,
  ) {
    skipLaneUiRef.current = true;
    loadedDetailIdRef.current = packId;
    setNextLaneHint(null);
    if (message) beginLaneAdvance(message, next);
    setLaneSwitching(false);
    const moving = packList.find((p) => p.packId === packId);
    if (next !== queue) {
      setPage(1);
      setPackList(moving ? [moving] : []);
      setQueue(next);
    }
    if (packId !== selectedId) setSelectedId(packId);
    router.replace(
      pickPackHref({ stage: next, pack: packId, order: orderId }),
      { scroll: false },
    );
    if (next === queue) {
      void loadList({ silent: true, forQueue: next });
      void loadQueueCounts();
    }
  }

  useEffect(() => {
    if (!laneAdvance) return;
    const target = laneAdvanceTargetRef.current;
    if (target && queue !== target) return;
    if (detailLoading) return;
    if (!selectedId) return;
    const t = window.setTimeout(() => clearLaneAdvance(), 450);
    return () => window.clearTimeout(t);
  }, [laneAdvance, queue, selectedId, detailLoading]);

  useEffect(() => {
    if (!selectedId) {
      setOrder(null);
      setSession(null);
      setDetailLoading(false);
      loadedDetailIdRef.current = null;
      return;
    }
    if (loadedDetailIdRef.current === selectedId) {
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    workGenRef.current += 1;
    const gen = workGenRef.current;
    setDetailLoading(true);
    setSession(null);
    setOrder(null);

    if (queue === "unassigned") {
      void consoleApi
        .getOrder(selectedId)
        .then((o) => {
          if (cancelled) return;
          loadedDetailIdRef.current = selectedId;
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
    const orderId =
      deskPack?.order.id ||
      (order?.packs?.some((p) => p.id === selectedId) ? order.id : null) ||
      deepLinkedOrderIdRef.current;
    if (!orderId) {
      setDetailLoading(false);
      return () => {
        cancelled = true;
      };
    }
    deepLinkedOrderIdRef.current = orderId;

    void Promise.all([
      consoleApi.getOrder(orderId),
      consoleApi
        .getFulfillmentSession(orderId, selectedId)
        .catch(() => null as ApiFulfillmentSession | null),
    ])
      .then(([o, s]) => {
        if (cancelled) return;
        loadedDetailIdRef.current = selectedId;
        setOrder(o);
        applySession(s, selectedId, gen);
        const pack = o.packs?.find((p) => p.id === selectedId);
        setManualAwb(pack?.awbCode || o.trackingNumber || "");
        setManualCourier(o.courier || "Delhivery");
        setReassignWhId("");
        setReassignReason("");
        setWeightG(
          pack?.packageWeightG
            ? String(pack.packageWeightG)
            : suggestedWeightG(pack?.items ?? deskPack?.items ?? o.items),
        );
        applyPackagePreset(
          (pack?.packageType as PackageTypeId) || DEFAULT_PACKAGE_TYPE,
          pack?.packageTypeCustom,
        );
        if (pack?.packageLengthCm) setLenCm(String(pack.packageLengthCm));
        if (pack?.packageWidthCm) setWidCm(String(pack.packageWidthCm));
        if (pack?.packageHeightCm) setHtCm(String(pack.packageHeightCm));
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
    workGenRef.current += 1;
    // Instant feedback before the fetch effect runs
    setSelectedId(id);
    setDetailLoading(true);
    setOrder(null);
    setSession(null);
    loadedDetailIdRef.current = null;
  }

  const listPreview = useMemo(() => {
    if (!selectedId) return undefined;
    if (queue === "unassigned") {
      const o = orderList.find((row) => row.id === selectedId);
      if (!o) return undefined;
      return {
        orderNumber: o.orderNumber,
        packLabel: undefined as string | undefined,
        shipping: {
          city: o.shipping.city ?? "",
          pincode: o.shipping.pincode ?? "",
        },
      };
    }
    const pack = packList.find((p) => p.packId === selectedId);
    if (!pack) return undefined;
    return {
      orderNumber: pack.order.orderNumber,
      packLabel: pack.label,
      shipping: {
        city: pack.order.shippingCity ?? "",
        pincode: pack.order.shippingPincode ?? "",
      },
    };
  }, [selectedId, queue, orderList, packList]);

  async function refreshSelected() {
    if (!selectedId) return;
    const packId = selectedPackId;
    const gen = workGenRef.current;
    if (queue === "unassigned") {
      const o = await consoleApi.getOrder(selectedId);
      if (!isCurrentWork(selectedId, gen) && packId) return;
      if (workGenRef.current !== gen) return;
      setOrder(o);
    } else if (packId) {
      const deskPack = packList.find((p) => p.packId === packId);
      const orderId = deskPack?.order.id ?? order?.id;
      if (!orderId) return;
      const [o, s] = await Promise.all([
        consoleApi.getOrder(orderId),
        consoleApi
          .getFulfillmentSession(orderId, packId)
          .catch(() => null as ApiFulfillmentSession | null),
      ]);
      if (!isCurrentWork(packId, gen)) return;
      setOrder(o);
      applySession(s, packId, gen);
    }
    await loadList({ silent: true });
  }

  useEffect(() => {
    if (warehouses.length !== 1 || !selected?.id) return;
    if (selected.fulfillmentWarehouseId) return;
    if (autoAssignedWh.current === selected.id) return;
    autoAssignedWh.current = selected.id;
    void consoleApi
      .assignOrderWarehouse(
        selected.id,
        warehouses[0].id,
        "Single active warehouse",
      )
      .then(() => refreshSelected())
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, selected?.fulfillmentWarehouseId, warehouses]);

  async function startPick() {
    if (!selected || !selectedPackId) return;
    const packId = selectedPackId;
    const gen = workGenRef.current;
    if (selected.status === "CANCEL_REQUESTED") {
      toast.error(CANCEL_HOLD_COPY);
      return;
    }
    if (selected.status === "PAID") {
      toast.info("Confirm the order first — one confirm for all packs");
      return;
    }
    if (!selected.fulfillmentWarehouseId) {
      toast.info("Assign a fulfillment warehouse before picking");
      return;
    }
    if (
      selectedPack &&
      selectedPack.status !== "PLANNED" &&
      selectedPack.status !== "PICKING"
    ) {
      toast.info(
        `${selectedPack.label} is already ${packStatusLabel(selectedPack.status)} — open Pack or pick another pack`,
      );
      return;
    }
    setBusy("start");
    try {
      const next = await consoleApi.startPick(selected.id, packId);
      if (!applySession(next, packId, gen)) return;
      toast.success("Pick started — tap each line");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pickLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    const packId = selectedPackId;
    const gen = workGenRef.current;
    if (!selected.fulfillmentWarehouseId) {
      toast.info("Assign a fulfillment warehouse before picking");
      return;
    }
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pick-${itemId}`);
    try {
      const next = await consoleApi.pickLine(selected.id, packId, itemId);
      if (!applySession(next, packId, gen)) return;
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
    const packId = selectedPackId;
    const gen = workGenRef.current;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pick-${itemId}`);
    try {
      const next = await consoleApi.unpickLine(selected.id, packId, itemId);
      if (!applySession(next, packId, gen)) return;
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
    const packId = selectedPackId;
    const gen = workGenRef.current;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pack-${itemId}`);
    try {
      const next = await consoleApi.unpackLine(selected.id, packId, itemId);
      if (!applySession(next, packId, gen)) return;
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
    if (!selected || !deskSession || !selectedPackId) return;
    if (selected.status === "CANCEL_REQUESTED") {
      toast.error(CANCEL_HOLD_COPY);
      return;
    }
    const packId = selectedPackId;
    const gen = workGenRef.current;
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
      const packLine = (selected.packs ?? [])
        .flatMap((p) => p.items)
        .find((i) => i.id === item.id);
      const need = shippableQty(packLine ?? item);
      if (need < 1) return false;
      const line = deskSession.lines.find((l) => l.orderItemId === item.id);
      return !line || line.pickedQty < need;
    });
    if (incomplete.length > 0) {
      toast.info(
        `Pick remaining lines or short-pick missing SKUs (${incomplete.length} open)`,
      );
      return;
    }
    const stagedCount = (selected.packs ?? []).filter((p) =>
      Boolean(p.failIntentAt),
    ).length;
    setBusy("complete");
    beginLaneAdvance("Pick complete — opening Pack…", "packing");
    try {
      const nextSession = await consoleApi.completePick(selected.id, packId);
      const o = await consoleApi.getOrder(selected.id);
      if (!isCurrentWork(packId, gen)) {
        clearLaneAdvance();
        return;
      }
      setOrder(o);
      toast.success(
        stagedCount > 0
          ? `Pick complete · ${stagedCount} pack${stagedCount === 1 ? "" : "s"} failed & refunded`
          : "Pick complete — pack next",
      );
      advanceToLane(
        "packing",
        packId,
        selected.id,
        "Pick complete — opening Pack…",
      );
      applySession(nextSession, packId, gen);
    } catch (e) {
      clearLaneAdvance();
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function startPack() {
    if (!selected || !selectedPackId) return;
    if (selected.status === "CANCEL_REQUESTED") {
      toast.error(CANCEL_HOLD_COPY);
      return;
    }
    const packId = selectedPackId;
    const gen = workGenRef.current;
    setBusy("start");
    try {
      const next = await consoleApi.startPack(selected.id, packId);
      if (!applySession(next, packId, gen)) return;
      toast.success("Pack started — tap each line");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function packLine(itemId: string) {
    if (!selected || !selectedPackId) return;
    const packId = selectedPackId;
    const gen = workGenRef.current;
    const item = selected.items.find((i) => i.id === itemId);
    setBusy(`pack-${itemId}`);
    try {
      const next = await consoleApi.packLine(selected.id, packId, itemId);
      if (!applySession(next, packId, gen)) return;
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
    if (!selected || !deskSession || !selectedPackId) return;
    if (selected.status === "CANCEL_REQUESTED") {
      toast.error(CANCEL_HOLD_COPY);
      return;
    }
    const packId = selectedPackId;
    const gen = workGenRef.current;
    const exceptionIds = new Set(
      (selected.packs ?? [])
        .filter((p) => p.status === "EXCEPTION" || p.status === "CANCELLED")
        .flatMap((p) => p.items.map((i) => i.id)),
    );
    const blockedUnpicked = selected.items.filter((item) => {
      const packLine = (selected.packs ?? [])
        .flatMap((p) => p.items)
        .find((i) => i.id === item.id);
      if (shippableQty(packLine ?? item) < 1) return false;
      const line = deskSession.lines.find((l) => l.orderItemId === item.id);
      const picked = line?.pickedQty ?? 0;
      return picked < 1 && !exceptionIds.has(item.id);
    });
    if (blockedUnpicked.length > 0) {
      toast.info(
        `Short-pick or Fail pack for ${blockedUnpicked.length} unpicked line${blockedUnpicked.length === 1 ? "" : "s"} before completing pack`,
      );
      return;
    }
    const allowIncomplete = (selected.packs ?? []).some(
      (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
    );
    setBusy("complete");
    beginLaneAdvance("Packed — opening Label…", "waybill");
    try {
      const next = await consoleApi.completePack(selected.id, packId, {
        allowIncomplete,
      });
      if (!applySession(next, packId, gen)) {
        clearLaneAdvance();
        return;
      }
      const o = await consoleApi.getOrder(selected.id);
      if (!isCurrentWork(packId, gen)) {
        clearLaneAdvance();
        return;
      }
      setOrder(o);
      toast.success("Packed — weigh and print label");
      advanceToLane(
        "waybill",
        packId,
        selected.id,
        "Packed — opening Label…",
      );
    } catch (e) {
      clearLaneAdvance();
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
    const lines = (pack?.items ?? [])
      .map((i) => ({
        orderItemId: i.id,
        productName: i.productName,
        size: i.size,
        quantity: shippableQty(i),
        imageUrl: i.imageUrl,
      }))
      .filter((l) => l.quantity > 0);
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
        setFailDialog(null);
        await refreshSelected();
        toast.success(
          `${res.packLabel} staged — refund on Complete pick`,
        );
      } else {
        beginLaneAdvance("Moving to Exceptions…", "failed");
        const res = await consoleApi.failPack(selected.id, failDialog.packId, {
          reason: formatFailPackReason(reason),
          restock: reason.restock,
        });
        setFailDialog(null);
        const o = await consoleApi.getOrder(selected.id);
        setOrder(o);
        toast.success(
          `${res.packLabel} failed · restocked · refund ${res.refundTicketNumber}`,
        );
        advanceToLane(
          "failed",
          failDialog.packId,
          selected.id,
          "Moving to Exceptions…",
        );
      }
    } catch (e) {
      clearLaneAdvance();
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
    const packLine = pack.items.find((i) => i.id === itemId);
    if (!packLine) return;
    const remaining = shippableQty(packLine);
    if (remaining < 1) {
      toast.info("This line is already short-picked");
      return;
    }
    const picked =
      deskSession?.lines.find((l) => l.orderItemId === itemId)?.pickedQty ?? 0;
    const unpicked = Math.max(0, remaining - picked);
    setShortPickDialog({
      packId: pack.id,
      packLabel: pack.label || `Pack ${pack.sequence}`,
      line: {
        orderItemId: packLine.id,
        productName: packLine.productName,
        size: packLine.size,
        quantity: packLine.quantity,
        failedQty: packLine.failedQty,
        imageUrl: packLine.imageUrl,
      },
      maxQty: remaining,
      defaultQty: unpicked > 0 ? unpicked : remaining,
    });
  }

  async function submitShortPick(reason: ShortPickReason) {
    if (!selected || !shortPickDialog) return;
    const packId = shortPickDialog.packId;
    setBusy(`short-${packId}`);
    try {
      const res = await consoleApi.shortPick(selected.id, packId, {
        orderItemId: shortPickDialog.line.orderItemId,
        quantity: reason.quantity,
        reason: `${reason.subject.trim()} — ${reason.message.trim()}`,
        restockQty: reason.restockQty,
      });
      setShortPickDialog(null);
      const o = await consoleApi.getOrder(selected.id);
      setOrder(o);
      if (res.packStatus === "EXCEPTION") {
        toast.success(
          `${res.packLabel} failed after short pick · refund ${res.refundTicketNumber ?? "n/a"}`,
        );
        advanceToLane("failed", packId, selected.id, "Moving to Exceptions…");
        return;
      }
      await refreshSelected();
      toast.success(
        `Short pick ×${res.shortQty} · remaining ships on ${res.packLabel}${
          res.refundTicketNumber ? ` · ${res.refundTicketNumber}` : ""
        }`,
      );
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    } finally {
      setBusy(null);
    }
  }

  async function generateWaybill(packId?: string) {
    if (!selected) return;
    if (selected.status === "CANCEL_REQUESTED") {
      toast.error(CANCEL_HOLD_COPY);
      return;
    }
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
    if (!alreadyHasAwb) {
      beginLaneAdvance("Waybill ready — opening Handoff…", "ready");
    }
    try {
      let awb = targetPack?.awbCode || selected.trackingNumber || undefined;
      if (!alreadyHasAwb) {
        await consoleApi.generateWaybill(selected.id, {
          weightG: g,
          lengthCm: Number(lenCm) || undefined,
          widthCm: Number(widCm) || undefined,
          heightCm: Number(htCm) || undefined,
          packId: targetPackId,
          packageType,
          packageTypeCustom:
            packageType === "CUSTOM" ? packageCustom.trim() || undefined : undefined,
          plasticPackaging:
            packageType === "CUSTOM" ? customPlastic : undefined,
        });
        const o = await consoleApi.getOrder(selected.id);
        setOrder(o);
        awb =
          (targetPackId
            ? o.packs?.find((p) => p.id === targetPackId)?.awbCode
            : o.packs?.[0]?.awbCode) ||
          o.trackingNumber ||
          awb;
        toast.success(
          targetPack
            ? `Waybill ready · ${targetPack.label} — ready for pickup`
            : "Waybill ready — ready for pickup",
        );
        if (targetPackId) {
          advanceToLane(
            "ready",
            targetPackId,
            selected.id,
            "Waybill ready — opening Handoff…",
          );
        } else {
          clearLaneAdvance();
        }
      }
      await consoleApi.printShippingLabel(selected.id, targetPackId, {
        orderNumber: selected.orderNumber,
        awb,
        paper: "a4",
      });
    } catch (e) {
      clearLaneAdvance();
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
      const o = await consoleApi.getOrder(selected.id);
      setOrder(o);
      if (res.simulation?.started) {
        toast.success("Pickup booked — waiting for courier collect");
      } else {
        toast.success(
          res.pickupExternalId
            ? `Pickup booked · ${res.pickupExternalId}`
            : "Pickup booked — waiting on Handoff",
        );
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

  async function printLabel(paper: "a4" | "4x6", packId?: string) {
    if (!selected) return;
    const targetPackId = packId ?? selectedPackId ?? undefined;
    const awb =
      selected.packs?.find((p) => p.id === targetPackId)?.awbCode ||
      selected.trackingNumber ||
      undefined;
    setBusy(
      paper === "4x6"
        ? `print-4x6-${targetPackId || "x"}`
        : `print-a4-${targetPackId || "x"}`,
    );
    try {
      await consoleApi.printShippingLabel(selected.id, targetPackId, {
        orderNumber: selected.orderNumber,
        awb,
        paper,
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function printInvoice(paper: "a4" | "thermal") {
    if (!selected) return;
    setInvoicePaperBusy(paper);
    try {
      await consoleApi.printOrderInvoice(selected.id, {
        orderNumber: selected.orderNumber,
        paper,
      });
      toast.success(
        paper === "thermal"
          ? "Invoice sent to thermal printer — pack it in the parcel"
          : "Invoice sent to A4 printer — pack it in the parcel",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInvoicePaperBusy(null);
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
    <RequireRole permission="pick_pack">
      <div className="animate-fade-up">
      {laneAdvance ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(10,10,10,0.45)]"
          role="alertdialog"
          aria-busy="true"
          aria-live="assertive"
        >
          <BrandLoader label={laneAdvance} />
        </div>
      ) : null}
      <PageHeader
        title="Pick & pack"
        description="Pick → pack → weigh & label → one waybill from the default warehouse."
        actions={
          (simPickup || simAfterPickup) && shippingProvider === "delhivery" ? (
            <Link href={ROUTES.shipping} className="text-xs text-[var(--accent)] hover:underline">
              Shipping
            </Link>
          ) : undefined
        }
      />

      <Panel flush className="mb-3 overflow-hidden">
        <Tabs
          className="px-2 sm:px-3"
          value={queue}
          onChange={(v) => {
            if (laneAdvance) return;
            switchLane(v as Queue);
          }}
          options={[
            ...PIPELINE.map((step) => ({
              value: step.id,
              label: step.label,
              count: queueCounts[step.id],
            })),
            {
              value: "unassigned",
              label: "Needs warehouse",
              count: queueCounts.unassigned,
            },
          ]}
        />

        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Search order # or name…"
              className="min-w-[14rem]"
            />
            {warehouses.length > 1 ? (
            <ListSelect
              label="Warehouse"
              value={warehouseFilter}
              onChange={setWarehouseFilter}
              options={[
                { value: "ALL", label: "All warehouses" },
                ...warehouses.map((w) => ({ value: w.id, label: w.code })),
              ]}
            />
            ) : null}
          </div>
        </div>
      </Panel>

      <div className="console-split console-split--action-wide">
        <Panel flush>
          <PanelLoaderStage
            loading={loading}
            loaderLabel="Loading queue…"
            stageKey={`${queue}-${page}`}
            minHeight={360}
            dimContent={false}
          >
            <ul key={queue} className="divide-y divide-line">
              {isPackLane
                ? packList.map((p, i) => {
                    const qty = p.items.reduce((n, i) => n + i.quantity, 0);
                    const isActive = p.packId === selectedId;
                    const isLoadingRow = isActive && detailLoading;
                    return (
                      <li
                        key={p.packId}
                        className="desk-list-row"
                        style={{ animationDelay: `${Math.min(i, 10) * 28}ms` }}
                      >
                        <button
                          type="button"
                          onClick={() => selectOrder(p.packId)}
                          aria-current={isActive ? "true" : undefined}
                          aria-busy={isLoadingRow || undefined}
                          className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors ${
                            isActive
                              ? "bg-[var(--accent-soft)] ring-inset ring-1 ring-[var(--accent)]/25"
                              : "hover:bg-[var(--paper-deep)]"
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
                                <SoftBadge>
                                  {packStatusLabel(p.status)}
                                </SoftBadge>
                              )}
                            </span>
                          </span>
                          <OrderLineThumbs items={p.items} />
                        </button>
                      </li>
                    );
                  })
                : orderList.map((o, i) => {
                    const qty = o.items.reduce((n, i) => n + i.quantity, 0);
                    const isActive = o.id === selectedId;
                    const isLoadingRow = isActive && detailLoading;
                    const wh = o.fulfillmentWarehouse;
                    const packCount = o.packs?.length ?? 0;
                    return (
                      <li
                        key={o.id}
                        className="desk-list-row"
                        style={{ animationDelay: `${Math.min(i, 10) * 28}ms` }}
                      >
                        <button
                          type="button"
                          onClick={() => selectOrder(o.id)}
                          aria-current={isActive ? "true" : undefined}
                          aria-busy={isLoadingRow || undefined}
                          className={`flex w-full items-start gap-3 px-3 py-3 text-left transition-colors ${
                            isActive
                              ? "bg-[var(--accent-soft)] ring-inset ring-1 ring-[var(--accent)]/25"
                              : "hover:bg-[var(--paper-deep)]"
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
                                <span className="text-[var(--accent)]">No warehouse</span>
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
                <li className="p-0">
                  <EmptyState
                    title="Nothing in this stage"
                    description="Orders will appear here as they move through the desk."
                  />
                </li>
              ) : null}
            </ul>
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
          </PanelLoaderStage>
        </Panel>

        <div className="space-y-3">
          {detailLoading ? (
            <Panel className="relative min-h-[280px]">
              <div className="mb-4 border-b border-line pb-3">
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Loading {isPackLane ? "pack" : "order"}
                </p>
                <h2 className="mt-1 text-sm font-semibold">
                  {listPreview?.orderNumber || "…"}
                  {listPreview?.packLabel ? ` · ${listPreview.packLabel}` : ""}
                </h2>
                {listPreview ? (
                  <p className="mt-1 text-xs text-muted">
                    {listPreview.shipping.city} {listPreview.shipping.pincode}
                  </p>
                ) : null}
              </div>
              <div className="flex min-h-[200px] items-center justify-center">
                <CircleLoader label="Loading details…" />
              </div>
            </Panel>
          ) : !selected ? (
            <Panel className="min-h-[280px]">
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
            <div key={selectedId || "none"} className="desk-detail-enter space-y-3">
              <Panel className="relative z-30">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted">
                      Now working ·{" "}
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
                  <div className="flex flex-wrap items-center gap-2">
                    {selected.status === "PAID" && !cancelHold ? (
                      <Button
                        size="sm"
                        loading={confirmBusy}
                        onClick={() => {
                          setConfirmBusy(true);
                          void consoleApi
                            .updateOrder(selected.id, { status: "CONFIRMED" })
                            .then(() => refreshSelected())
                            .then(() => toast.success("Order confirmed — start pick for this pack"))
                            .catch((e) => toast.error((e as Error).message))
                            .finally(() => setConfirmBusy(false));
                        }}
                      >
                        Confirm order
                      </Button>
                    ) : null}
                    <Link href={orderDetailPath(selected.id)}>
                      <Button size="sm" variant="secondary">
                        Order detail
                      </Button>
                    </Link>
                    {selected.status !== "PENDING_PAYMENT" &&
                    selected.status !== "FAILED_PAYMENT" ? (
                      <>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={invoicePaperBusy === "a4"}
                        onClick={() => void printInvoice("a4")}
                      >
                        Print invoice (A4)
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={invoicePaperBusy === "thermal"}
                        onClick={() => void printInvoice("thermal")}
                      >
                        Print invoice (thermal)
                      </Button>
                      </>
                    ) : null}
                    {nextLaneHint ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => switchLane(nextLaneHint.stage)}
                      >
                        {nextLaneHint.label}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {cancelHold ? (
                  <div className="mt-3 rounded-[8px] border border-amber-400/40 bg-amber-50 px-3 py-2 text-xs text-ink">
                    {CANCEL_HOLD_COPY} Put the pieces back. This order will leave the pick queue.
                  </div>
                ) : selected.status === "PAID" ? (
                  <div className="mt-3 rounded-[8px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-2 text-xs text-ink">
                    {(selected.packs?.length ?? 0) > 1
                      ? `Confirm this order once (covers every pack). Then start pick for ${selectedPack?.label || "this pack"} — packs pick independently.`
                      : `Confirm this order, then start pick${selectedPack?.label ? ` for ${selectedPack.label}` : ""}.`}
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <SoftBadge>
                    {selectedPack?.warehouse?.code ||
                      selected.fulfillmentWarehouse?.code ||
                      "No warehouse"}
                  </SoftBadge>
                  {selectedPack ? (
                    <SoftBadge>{packStatusLabel(selectedPack.status)}</SoftBadge>
                  ) : (
                    <StatusBadge
                      status={selected.status}
                      label={
                        STATUS_LABEL[selected.status as OrderStatus] ||
                        selected.status
                      }
                    />
                  )}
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
                  </div>
                ) : null}

                {warehouses.length > 1 ? (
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
                    <p className="mt-1.5 text-[11px] text-[var(--accent)]">
                      No warehouse on this order — assign one before picking.
                    </p>
                  ) : null}
                </label>
                ) : (
                  <p className="mt-4 text-sm text-muted">
                    Pickup:{" "}
                    <span className="font-medium text-ink">
                      {warehouses[0]?.code || "—"}
                      {warehouses[0]?.name ? ` — ${warehouses[0].name}` : ""}
                    </span>
                    {!selected.fulfillmentWarehouseId ? (
                      <span className="mt-1 block text-[11px] text-[var(--accent)]">
                        Assigning the active warehouse…
                      </span>
                    ) : null}
                  </p>
                )}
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
              {deskStep === "failed" ? (
                <Panel>
                  <h3 className="text-sm font-semibold text-ink">Exception</h3>
                  <p className="mt-1 text-xs text-muted">
                    This pack failed fulfillment. Review the reason and open
                    Finance if a refund ticket was created.
                  </p>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Pack status</dt>
                      <dd>
                        <SoftBadge tone="danger">
                          {packStatusLabel(selectedPack?.status || "EXCEPTION")}
                        </SoftBadge>
                      </dd>
                    </div>
                    {selectedPack?.exceptionNote ? (
                      <div>
                        <dt className="text-muted">Reason</dt>
                        <dd className="mt-1 text-ink">
                          {selectedPack.exceptionNote}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href={orderDetailPath(selected.id)}>
                      <Button size="sm" variant="secondary">
                        Open order
                      </Button>
                    </Link>
                    <Link href={ROUTES.financeRefunds}>
                      <Button size="sm" variant="secondary">
                        Finance refunds
                      </Button>
                    </Link>
                  </div>
                </Panel>
              ) : null}

              {deskStep === "to_pick" ? (
                selectedPack &&
                (deskSession?.phase === "PACKING" ||
                  deskSession?.phase === "DONE" ||
                  (selectedPack.status !== "PLANNED" &&
                    selectedPack.status !== "PICKING")) ? (
                  <Panel>
                    <h3 className="text-sm font-semibold text-ink">
                      Pick complete for {selectedPack.label}
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      Pick is done for this pack. Open Pack to continue, or
                      select another pack on the left.
                    </p>
                    <div className="mt-3">
                      <Button
                        size="sm"
                        onClick={() => {
                          if (selectedPack.id && selected.id) {
                            advanceToLane("packing", selectedPack.id, selected.id);
                          } else {
                            switchLane("packing");
                          }
                        }}
                      >
                        Open Pack
                      </Button>
                    </div>
                  </Panel>
                ) : (
                <GuidedLinesPanel
                  key={selectedPackId || "pick"}
                  title="Pick from shelf"
                  order={selected}
                  session={
                    deskSession?.phase === "PICKING" ? deskSession : null
                  }
                  phase="PICKING"
                  busy={busy}
                  blocked={
                    cancelHold ||
                    !selected.fulfillmentWarehouseId ||
                    (selected.status === "PAID" &&
                      (selectedPack?.status === "PLANNED" || !selectedPack) &&
                      deskSession?.phase !== "PICKING")
                  }
                  blockedReason={
                    cancelHold
                      ? CANCEL_HOLD_COPY
                      : !selected.fulfillmentWarehouseId
                      ? "Select and confirm a fulfillment warehouse above, then start picking."
                      : `Confirm the order first — one confirm for all packs. Then start pick for ${selectedPack?.label || "this pack"}.`
                  }
                  onStart={() => void startPick()}
                  onLine={(id) => void pickLine(id)}
                  onComplete={() => void completePick()}
                  onUnpickLine={(id) => void unpickLine(id)}
                  onCantFulfillLine={(id) => void cantFulfillLine(id)}
                  onClearFailIntent={(id) => void clearFailIntent(id)}
                  onFailPack={(id) =>
                    openFailPack(
                      id,
                      selectedPack?.label || "Pack",
                      undefined,
                      "stage",
                    )
                  }
                />
                )
              ) : null}

              {deskStep === "packing" ? (
                <GuidedLinesPanel
                  key={selectedPackId || "pack"}
                  title="Pack into parcel"
                  order={selected}
                  session={
                    deskSession?.phase === "PACKING" ? deskSession : null
                  }
                  phase="PACKING"
                  busy={busy}
                  blocked={cancelHold || !selected.fulfillmentWarehouseId}
                  blockedReason={
                    cancelHold
                      ? CANCEL_HOLD_COPY
                      : "Assign a fulfillment warehouse before packing."
                  }
                  onStart={() => void startPack()}
                  onLine={(id) => void packLine(id)}
                  onComplete={() => void completePack()}
                  onUnpackLine={(id) => void unpackLine(id)}
                  onCantFulfillLine={(id) => void cantFulfillLine(id)}
                  onFailPack={(id) =>
                    openFailPack(
                      id,
                      selectedPack?.label || "Pack",
                      undefined,
                      "commit",
                    )
                  }
                />
              ) : null}

              {deskStep === "waybill" ? (
                <Panel>
                  <h2 className="text-sm font-semibold">Weigh & print label</h2>
                  {cancelHold ? (
                    <p className="mt-2 text-xs text-ink">{CANCEL_HOLD_COPY}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted">
                    Pick a flyer or carton (or Custom), weigh the packed parcel,
                    then generate the waybill. A4 is the default print; 4×6 is
                    for the label printer.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="col-span-2">
                      <span className="field-label">Box type</span>
                      <select
                        className="field"
                        value={packageType}
                        onChange={(e) =>
                          applyPackagePreset(e.target.value as PackageTypeId)
                        }
                      >
                        {packageTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {packageType === "CUSTOM" ? (
                      <>
                      <label className="col-span-2">
                        <span className="field-label">Custom type</span>
                        <input
                          className="field"
                          value={packageCustom}
                          onChange={(e) => setPackageCustom(e.target.value)}
                          placeholder="e.g. Gift box"
                        />
                      </label>
                      <label className="col-span-2 flex items-center gap-2 text-xs text-ink">
                        <input
                          type="checkbox"
                          checked={customPlastic}
                          onChange={(e) => setCustomPlastic(e.target.checked)}
                        />
                        Plastic flyer (Delhivery plastic packaging)
                      </label>
                      </>
                    ) : null}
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
                                <div className="flex flex-wrap gap-1.5">
                                <Button
                                  size="sm"
                                  loading={busy === `waybill-${p.id}`}
                                  disabled={!p.warehouse.id || cancelHold}
                                  onClick={() => void generateWaybill(p.id)}
                                >
                                  {p.awbCode
                                    ? "Print label (A4)"
                                    : "Generate waybill"}
                                </Button>
                                {p.awbCode ? (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    loading={busy === `print-4x6-${p.id}`}
                                    onClick={() => void printLabel("4x6", p.id)}
                                  >
                                    Print label (4×6)
                                  </Button>
                                ) : null}
                                </div>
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
                        className="text-[var(--accent)] hover:underline"
                        onClick={() => switchLane("ready")}
                      >
                        Handoff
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
                      {displayAwb ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy === `print-a4-${selectedPackId || "x"}`}
                            onClick={() => void printLabel("a4")}
                          >
                            Print label (A4)
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy === `print-4x6-${selectedPackId || "x"}`}
                            onClick={() => void printLabel("4x6")}
                          >
                            Print label (4×6)
                          </Button>
                        </>
                      ) : null}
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
                      {displayAwb ? (
                        <Link
                          href={shippingHref({ orderId: selected.id })}
                          className="text-xs text-[var(--accent)] hover:underline"
                        >
                          Shipping status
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
            </div>
          )}
        </div>
      </div>
      {failDialog ? (
        <FailPackReasonDialog
          packLabel={failDialog.packLabel}
          itemName={failDialog.itemName}
          lines={failDialog.lines}
          mode={failDialog.mode}
          multiPack={(order?.packs?.length ?? 0) > 1}
          busy={busy === `fail-${failDialog.packId}`}
          onCancel={() => {
            if (busy?.startsWith("fail-")) return;
            setFailDialog(null);
          }}
          onConfirm={(reason) => submitFailPack(reason)}
        />
      ) : null}
      {shortPickDialog ? (
        <ShortPickDialog
          packLabel={shortPickDialog.packLabel}
          line={shortPickDialog.line}
          maxQty={shortPickDialog.maxQty}
          defaultQty={shortPickDialog.defaultQty}
          busy={busy === `short-${shortPickDialog.packId}`}
          onCancel={() => {
            if (busy?.startsWith("short-")) return;
            setShortPickDialog(null);
          }}
          onConfirm={(reason) => submitShortPick(reason)}
        />
      ) : null}
      </div>
    </RequireRole>
  );
}

export default function PickPackPage() {
  return (
    <Suspense
      fallback={<SectionLoader label="Loading Pick & pack…" minHeightClass="min-h-[480px]" />}
    >
      <PickPackInner />
    </Suspense>
  );
}
