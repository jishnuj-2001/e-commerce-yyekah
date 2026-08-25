"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Thumb } from "@/components/thumb";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  StatusBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { useToast } from "@/components/toast";
import {
  consoleApi,
  type ApiOrder,
  type ApiWarehouse,
} from "@/lib/api";
import { OrderStatus, STATUS_LABEL, formatINR, formatDate } from "@/lib/mock-data";

type Queue =
  | "to_pick"
  | "packing"
  | "waybill"
  | "ready"
  | "out"
  | "unassigned";

const QUEUE_STATUS: Record<Queue, OrderStatus | undefined> = {
  to_pick: "PAID",
  packing: "CONFIRMED",
  waybill: "PACKED",
  ready: "PACKED",
  out: "SHIPPED",
  unassigned: undefined,
};

export default function PickPackPage() {
  const toast = useToast();
  const [warehouses, setWarehouses] = useState<ApiWarehouse[]>([]);
  const [warehouseFilter, setWarehouseFilter] = useState<string>("ALL");
  const [queue, setQueue] = useState<Queue>("to_pick");
  const [list, setList] = useState<ApiOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [manualAwb, setManualAwb] = useState("");
  const [manualCourier, setManualCourier] = useState("Shiprocket Simulator");

  const selected = order;

  async function loadList() {
    setLoading(true);
    try {
      const res = await consoleApi.listOrders({
        status: queue === "to_pick" ? undefined : QUEUE_STATUS[queue],
        warehouseId:
          warehouseFilter !== "ALL" && queue !== "unassigned"
            ? warehouseFilter
            : undefined,
        unassigned: queue === "unassigned" ? true : undefined,
        page: 1,
        pageSize: 50,
        sort: "newest",
      });
      let items = res.items;
      if (queue === "to_pick") {
        items = items.filter(
          (o) => o.status === "PAID" || o.status === "CONFIRMED",
        );
      }
      if (queue === "ready") {
        items = items.filter(
          (o) =>
            o.status === "PACKED" &&
            o.shipment?.status === "PICKUP_SCHEDULED",
        );
      }
      if (queue === "waybill") {
        items = items.filter(
          (o) =>
            o.status === "PACKED" &&
            o.shipment?.status !== "PICKUP_SCHEDULED",
        );
      }
      setList(items);
      if (selectedId && !items.some((i) => i.id === selectedId)) {
        setSelectedId(items[0]?.id ?? null);
      } else if (!selectedId && items[0]) {
        setSelectedId(items[0].id);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void consoleApi
      .listWarehouses({ activeOnly: true })
      .then(setWarehouses)
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, warehouseFilter]);

  useEffect(() => {
    if (!selectedId) {
      setOrder(null);
      return;
    }
    void consoleApi
      .getOrder(selectedId)
      .then((o) => {
        setOrder(o);
        setManualAwb(o.trackingNumber || "");
        setManualCourier(o.courier || "Shiprocket Simulator");
      })
      .catch((e) => toast.error((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const whOptions = useMemo(
    () => [
      { value: "ALL", label: "All warehouses" },
      ...warehouses.map((w) => ({ value: w.id, label: w.code })),
    ],
    [warehouses],
  );

  async function refreshSelected() {
    if (!selectedId) return;
    const o = await consoleApi.getOrder(selectedId);
    setOrder(o);
    await loadList();
  }

  async function markConfirmed() {
    if (!selected) return;
    setBusy("confirm");
    try {
      await consoleApi.updateOrder(selected.id, { status: "CONFIRMED" });
      await refreshSelected();
      toast.success("Marked confirmed — ready to pack");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function markPacked() {
    if (!selected) return;
    setBusy("pack");
    try {
      await consoleApi.updateOrder(selected.id, { status: "PACKED" });
      await refreshSelected();
      toast.success("Marked packed");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function generateWaybill() {
    if (!selected) return;
    setBusy("waybill");
    try {
      await consoleApi.generateWaybill(selected.id);
      await refreshSelected();
      toast.success("Waybill generated");
      await consoleApi.openShippingLabel(selected.id);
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
      await consoleApi.readyForPickup(selected.id);
      await refreshSelected();
      toast.success("Pickup scheduled");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function markShipped() {
    if (!selected) return;
    if (!selected.trackingNumber && !manualAwb.trim()) {
      toast.info("Generate a waybill or enter AWB first");
      return;
    }
    setBusy("ship");
    try {
      await consoleApi.updateOrder(selected.id, {
        status: "SHIPPED",
        trackingNumber:
          selected.trackingNumber || manualAwb.trim() || undefined,
        courier: selected.courier || manualCourier,
      });
      await refreshSelected();
      toast.success("Marked shipped");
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

  async function reassign(warehouseId: string) {
    if (!selected) return;
    setBusy("wh");
    try {
      await consoleApi.assignOrderWarehouse(selected.id, warehouseId);
      await refreshSelected();
      toast.success("Warehouse assigned");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        eyebrow="Operations"
        title="Pick & Pack"
        description="Warehouse desk — pack, waybill, ready for pickup, and ship."
      />

      <div className="console-toolbar">
        <SegmentedControl
          value={warehouseFilter}
          onChange={setWarehouseFilter}
          options={whOptions}
        />
        <SegmentedControl
          value={queue}
          onChange={(v) => setQueue(v as Queue)}
          options={[
            { value: "to_pick", label: "To pick" },
            { value: "packing", label: "Packing" },
            { value: "waybill", label: "Waybill" },
            { value: "ready", label: "Ready" },
            { value: "out", label: "Out" },
            { value: "unassigned", label: "Needs WH" },
          ]}
        />
      </div>

      <div className="console-split">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={6} />
          ) : (
            <table className="console-table">
              <thead>
                <tr>
                  <th className="w-12" />
                  <th>Order</th>
                  <th>WH</th>
                  <th>Status</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {list.map((o) => (
                  <tr
                    key={o.id}
                    className={
                      o.id === selectedId
                        ? "cursor-pointer bg-[rgba(148,163,184,0.14)]"
                        : "cursor-pointer"
                    }
                    onClick={() => setSelectedId(o.id)}
                  >
                    <td>
                      <Thumb
                        src={o.items.find((i) => i.imageUrl)?.imageUrl}
                        alt=""
                      />
                    </td>
                    <td>
                      <p className="font-medium">{o.orderNumber}</p>
                      <p className="text-[11px] text-muted">
                        {formatDate(o.createdAt)}
                      </p>
                    </td>
                    <td className="text-xs">
                      {o.fulfillmentWarehouse?.code || (
                        <span className="text-terracotta">—</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge
                        status={o.status}
                        label={
                          STATUS_LABEL[o.status as OrderStatus] || o.status
                        }
                      />
                    </td>
                    <td className="tabular-nums">
                      {formatINR(o.totalPaise / 100)}
                    </td>
                  </tr>
                ))}
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="!py-10 text-center text-muted">
                      Queue empty.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </Panel>

        <div className="space-y-4">
          {!selected ? (
            <Panel>
              <p className="text-sm text-muted">Select an order from the queue.</p>
            </Panel>
          ) : (
            <>
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">
                      {selected.orderNumber}
                    </h2>
                    <p className="mt-1 text-xs text-muted">
                      {selected.shipping.name} · {selected.shipping.city}{" "}
                      {selected.shipping.pincode}
                    </p>
                  </div>
                  <Link
                    href={`/orders/${selected.id}`}
                    className="text-xs text-terracotta hover:underline"
                  >
                    View order
                  </Link>
                </div>

                <label className="mt-4 block">
                  <FieldLabel info="Warehouse this order will pick and ship from.">
                    Fulfillment warehouse
                  </FieldLabel>
                  <ListSelect
                    className="w-full"
                    value={selected.fulfillmentWarehouseId || ""}
                    onChange={(v) => {
                      if (v) void reassign(v);
                    }}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...warehouses.map((w) => ({
                        value: w.id,
                        label: `${w.code} — ${w.name}`,
                      })),
                    ]}
                  />
                </label>
                {selected.estimatedDeliveryDays != null ? (
                  <p className="mt-2 text-[11px] text-muted">
                    ETA heuristic: ~{selected.estimatedDeliveryDays} days
                  </p>
                ) : null}

                <ul className="mt-4 space-y-2 border-t border-line pt-3">
                  {selected.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Thumb
                          src={item.imageUrl}
                          alt=""
                          className="h-10 w-8"
                        />
                        <span>
                          {item.productName}{" "}
                          <span className="text-muted">
                            · {item.size} ×{item.quantity}
                          </span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === "slip"}
                    onClick={() => {
                      setBusy("slip");
                      void consoleApi
                        .openPackingSlip(selected.id)
                        .catch((e) => toast.error((e as Error).message))
                        .finally(() => setBusy(null));
                    }}
                  >
                    Packing slip
                  </Button>
                  {selected.status === "PAID" ? (
                    <Button
                      size="sm"
                      loading={busy === "confirm"}
                      onClick={() => void markConfirmed()}
                    >
                      Start pick
                    </Button>
                  ) : null}
                  {selected.status === "CONFIRMED" ? (
                    <Button
                      size="sm"
                      loading={busy === "pack"}
                      onClick={() => void markPacked()}
                    >
                      Mark packed
                    </Button>
                  ) : null}
                </div>
              </Panel>

              <Panel>
                <h2 className="text-sm font-semibold">Waybill & ship</h2>
                {selected.trackingNumber ? (
                  <div className="mt-2 border border-line bg-cream/60 px-3 py-2 text-xs">
                    <p className="font-medium">
                      {selected.courier || "Courier"} · {selected.trackingNumber}
                    </p>
                    {selected.shipment?.status ? (
                      <p className="mt-1">
                        <SoftBadge>{selected.shipment.status}</SoftBadge>
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted">
                    No AWB yet — generate via simulator or enter manually.
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    loading={busy === "waybill"}
                    disabled={
                      !selected.fulfillmentWarehouseId ||
                      (selected.status !== "PACKED" &&
                        selected.status !== "CONFIRMED")
                    }
                    onClick={() => void generateWaybill()}
                  >
                    Generate waybill
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === "pickup"}
                    disabled={!selected.trackingNumber}
                    onClick={() => void readyPickup()}
                  >
                    Ready for pickup
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === "ship"}
                    disabled={!selected.trackingNumber && !manualAwb.trim()}
                    onClick={() => void markShipped()}
                  >
                    Mark shipped
                  </Button>
                  {selected.trackingNumber ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void consoleApi
                          .openShippingLabel(selected.id)
                          .catch((e) => toast.error((e as Error).message))
                      }
                    >
                      Print label
                    </Button>
                  ) : null}
                </div>

                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Manual AWB fallback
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
            </>
          )}
        </div>
      </div>
    </RequireRole>
  );
}
