"use client";

import { useState } from "react";
import { Thumb } from "@/components/thumb";
import { Button, Panel, Spinner } from "@/components/ui-kit";
import type { ApiFulfillmentSession, ApiOrder } from "@/lib/api";

type LineItem = {
  id: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
};

type PackGroup = {
  key: string;
  label: string;
  sublabel?: string;
  status?: string;
  staged?: boolean;
  items: LineItem[];
};

type Props = {
  title: string;
  order: ApiOrder;
  session: ApiFulfillmentSession | null;
  phase: "PICKING" | "PACKING";
  busy: string | null;
  blocked?: boolean;
  blockedReason?: string;
  onStart: () => void;
  onLine: (itemId: string) => void;
  onComplete: () => void;
  onUnpickLine?: (itemId: string) => void;
  onUnpackLine?: (itemId: string) => void;
  onCantFulfillLine?: (itemId: string) => void;
  onClearFailIntent?: (packId: string) => void;
};

function groupByPack(order: ApiOrder, items: LineItem[]): PackGroup[] {
  const packs = order.packs ?? [];
  if (packs.length === 0) {
    return [{ key: "all", label: "Order lines", items }];
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const assigned = new Set<string>();
  const groups: PackGroup[] = packs
    .slice()
    .sort((a, b) => a.sequence - b.sequence)
    .map((p) => {
      const packItems = p.items
        .map((pi) => byId.get(pi.id))
        .filter((x): x is LineItem => Boolean(x));
      for (const it of packItems) assigned.add(it.id);
      return {
        key: p.id,
        label: p.label || `Pack ${p.sequence}`,
        sublabel: `${p.warehouse.code}${
          p.estimatedDays ? ` · ~${p.estimatedDays}d` : ""
        } · ${packItems.length} line${packItems.length === 1 ? "" : "s"}`,
        status: p.status,
        staged: Boolean(p.failIntentAt),
        items: packItems,
      };
    });
  const orphan = items.filter((i) => !assigned.has(i.id));
  if (orphan.length > 0) {
    groups.push({
      key: "unassigned",
      label: "Unassigned lines",
      sublabel: "No pack yet — assign warehouse",
      items: orphan,
    });
  }
  return groups;
}

export function GuidedLinesPanel({
  title,
  order,
  session,
  phase,
  busy,
  blocked = false,
  blockedReason,
  onStart,
  onLine,
  onComplete,
  onUnpickLine,
  onUnpackLine,
  onCantFulfillLine,
  onClearFailIntent,
}: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);
  const lines = session?.lines ?? [];
  const items: LineItem[] = order.items;
  const packGroups = groupByPack(order, items);
  const lineBusyPrefix = phase === "PICKING" ? "pick-" : "pack-";
  const exceptionItemIds = new Set(
    (order.packs ?? [])
      .filter((p) => p.status === "EXCEPTION" || p.status === "CANCELLED")
      .flatMap((p) => p.items.map((i) => i.id)),
  );
  const stagedItemIds = new Set(
    (order.packs ?? [])
      .filter((p) => Boolean(p.failIntentAt))
      .flatMap((p) => p.items.map((i) => i.id)),
  );

  const progress = (item: LineItem) => {
    const line = lines.find((l) => l.orderItemId === item.id);
    if (!line) return 0;
    return phase === "PICKING" ? line.pickedQty : line.packedQty;
  };

  const pickedQty = (item: LineItem) => {
    const line = lines.find((l) => l.orderItemId === item.id);
    return line?.pickedQty ?? 0;
  };

  const lineComplete = (item: LineItem) => {
    if (exceptionItemIds.has(item.id)) return true;
    // Staged can’t-pick counts as resolved for Complete pick, but lines stay tappable.
    if (phase === "PICKING" && stagedItemIds.has(item.id)) return true;
    if (phase === "PICKING") return progress(item) >= item.quantity;
    const picked = pickedQty(item);
    if (picked < 1) return false;
    return progress(item) >= picked;
  };

  const allDone = items.every((i) => lineComplete(i));
  const remaining = items.filter((i) => !lineComplete(i));
  const active =
    items.find((i) => !lineComplete(i) && i.id === activeId) ||
    remaining[0] ||
    null;

  function tapItem(itemId: string) {
    if (blocked || busy != null) return;
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    if (exceptionItemIds.has(itemId)) return;
    if (phase === "PACKING" && pickedQty(item) < 1) return;
    // Allow picking staged lines (find stock → clears intent when pack fully picked).
    setActiveId(itemId);
    setCelebrateId(itemId);
    window.setTimeout(() => setCelebrateId(null), 900);
    onLine(itemId);
  }

  const canComplete =
    Boolean(session) && !blocked && allDone;

  const showPackHeaders = (order.packs?.length ?? 0) > 0;

  function renderLine(item: LineItem, packLabel?: string, packId?: string) {
    const qty = progress(item);
    const picked = pickedQty(item);
    const isCelebrating = celebrateId === item.id;
    const isLineBusy = busy === `${lineBusyPrefix}${item.id}`;
    const onException = exceptionItemIds.has(item.id);
    const staged = phase === "PICKING" && stagedItemIds.has(item.id);
    const fullyPicked =
      phase === "PICKING"
        ? qty >= item.quantity
        : picked > 0 && progress(item) >= picked;
    const done = onException || (staged ? true : fullyPicked);
    const isActive = !done && !staged && active?.id === item.id;
    const notPicked = phase === "PACKING" && picked < 1 && !onException;
    const denom =
      phase === "PACKING"
        ? picked > 0
          ? picked
          : item.quantity
        : item.quantity;
    const canTapPick =
      phase === "PICKING" &&
      !onException &&
      !blocked &&
      busy == null &&
      (staged || !fullyPicked);

    return (
      <li key={item.id} className="space-y-1">
        <button
          type="button"
          disabled={
            onException ||
            blocked ||
            busy != null ||
            notPicked ||
            (phase === "PACKING" && fullyPicked) ||
            (phase === "PICKING" && fullyPicked && !staged)
          }
          onClick={() => {
            if (canTapPick || (phase === "PACKING" && !notPicked && !fullyPicked))
              tapItem(item.id);
          }}
          className={`flex w-full items-center justify-between gap-2 border px-2 py-2 text-left transition duration-200 ${
            isCelebrating
              ? "scale-[1.01] border-sage bg-sage/15 shadow-[0_0_0_2px_rgba(90,140,110,0.35)]"
              : onException
                ? "border-[var(--danger)]/40 bg-[var(--danger-soft)]"
                : staged
                  ? "border-amber-500/40 bg-amber-500/[0.08]"
                  : fullyPicked
                    ? "border-sage/50 bg-sage/10"
                    : notPicked
                      ? "border-line bg-[var(--paper-deep)] opacity-80"
                      : isActive
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-line hover:bg-[var(--paper-deep)]"
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Thumb src={item.imageUrl} alt="" className="h-10 w-8" />
            <span>
              {item.productName}{" "}
              <span className="text-muted">
                · {item.size} ×{item.quantity}
              </span>
              {onException ? (
                <span className="ml-1.5 text-[11px] font-medium text-[var(--danger)]">
                  Pack failed
                </span>
              ) : staged ? (
                <span className="ml-1.5 text-[11px] font-medium text-amber-700">
                  Won’t ship · staged
                </span>
              ) : notPicked ? (
                <span className="ml-1.5 text-[11px] font-medium text-muted">
                  Not picked
                </span>
              ) : isCelebrating ? (
                <span className="ml-1.5 text-[11px] font-medium text-sage">
                  Recorded
                </span>
              ) : null}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
            {isLineBusy ? <Spinner size="sm" /> : null}
            {onException ? (
              <span className="font-medium text-[var(--danger)]">Failed</span>
            ) : staged ? (
              <span className="font-medium text-amber-700">Staged</span>
            ) : fullyPicked ? (
              <span className="font-medium text-sage">✓ Done</span>
            ) : (
              <span
                className={
                  isCelebrating ? "font-semibold text-sage" : undefined
                }
              >
                {qty}/{denom}
              </span>
            )}
          </span>
        </button>
        {(phase === "PICKING" && fullyPicked && !onException && !staged && onUnpickLine) ||
        (phase === "PACKING" && fullyPicked && !onException && onUnpackLine) ||
        (phase === "PICKING" && staged && packId && onClearFailIntent) ||
        (phase === "PICKING" && !onException && !staged && !fullyPicked && onCantFulfillLine) ||
        notPicked ? (
          <div className="flex justify-end gap-3 px-1">
            {phase === "PICKING" &&
            fullyPicked &&
            !onException &&
            !staged &&
            onUnpickLine ? (
              <button
                type="button"
                className="text-[11px] font-medium text-ink-soft underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy != null || blocked}
                onClick={() => onUnpickLine(item.id)}
              >
                Unpick
              </button>
            ) : null}
            {phase === "PACKING" &&
            fullyPicked &&
            !onException &&
            onUnpackLine ? (
              <button
                type="button"
                className="text-[11px] font-medium text-ink-soft underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy != null || blocked}
                onClick={() => onUnpackLine(item.id)}
              >
                Unpack
              </button>
            ) : null}
            {phase === "PICKING" &&
            staged &&
            packId &&
            onClearFailIntent ? (
              <button
                type="button"
                className="text-[11px] font-medium text-amber-800 underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy != null || blocked}
                onClick={() => onClearFailIntent(packId)}
              >
                Undo can’t pick
              </button>
            ) : null}
            {(phase === "PICKING" &&
              !fullyPicked &&
              !onException &&
              !staged &&
              onCantFulfillLine) ||
            (notPicked && onCantFulfillLine) ? (
              <button
                type="button"
                className="text-[11px] font-medium text-[var(--danger)] underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy != null || blocked}
                onClick={() => onCantFulfillLine(item.id)}
              >
                {phase === "PICKING"
                  ? packLabel
                    ? `Can’t pick — stage ${packLabel}`
                    : "Can’t pick — stage pack"
                  : packLabel
                    ? `Can’t fulfill — fail ${packLabel}`
                    : "Can’t fulfill — fail pack"}
              </button>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <Panel>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs text-muted">
        {phase === "PICKING"
          ? showPackHeaders
            ? "Lines are grouped by pack. Can’t pick stages a pack (amber) — refund only runs when you Complete pick. You can still pick staged lines if you find them."
            : "Tap a line to pick it. Can’t pick stages the pack until Complete pick."
          : showPackHeaders
            ? "Pack each group into its box. Unpicked lines must fail their pack before you finish."
            : "Tap a line when it is in the box. Only picked lines can be packed."}
      </p>
      {blocked ? (
        <div className="mt-3 border border-line bg-[var(--paper-deep)] px-3 py-3 text-xs text-muted">
          {blockedReason ||
            "Assign a fulfillment warehouse above before continuing."}
        </div>
      ) : !session ? (
        <div className="mt-3">
          <Button size="sm" loading={busy === "start"} onClick={onStart}>
            {phase === "PICKING" ? "Start pick session" : "Start pack session"}
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-3 space-y-4">
            {packGroups.map((group) => {
              const failed =
                group.status === "EXCEPTION" || group.status === "CANCELLED";
              const staged = Boolean(group.staged) && !failed;
              const groupDone =
                group.items.length > 0 &&
                group.items.every((i) => lineComplete(i));
              const packLabelForAction =
                showPackHeaders &&
                group.key !== "all" &&
                group.key !== "unassigned"
                  ? group.label
                  : undefined;
              return (
                <section
                  key={group.key}
                  className={`space-y-2 ${
                    failed
                      ? "rounded-lg border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-2.5"
                      : staged
                        ? "rounded-lg border border-amber-500/35 bg-amber-500/[0.07] p-2.5"
                        : ""
                  }`}
                >
                  {showPackHeaders || group.key !== "all" ? (
                    <div
                      className={`flex flex-wrap items-baseline justify-between gap-2 pb-1.5 ${
                        failed
                          ? "border-b border-[var(--danger)]/25"
                          : staged
                            ? "border-b border-amber-500/25"
                            : "border-b border-line"
                      }`}
                    >
                      <div>
                        <h3
                          className={`text-xs font-semibold tracking-wide ${
                            failed
                              ? "text-[var(--danger)]"
                              : staged
                                ? "text-amber-800"
                                : "text-ink"
                          }`}
                        >
                          {group.label}
                          {failed ? (
                            <span className="ml-2 font-medium">Failed</span>
                          ) : staged ? (
                            <span className="ml-2 font-medium">
                              Won’t ship · staged
                            </span>
                          ) : groupDone ? (
                            <span className="ml-2 font-medium text-sage">
                              Done
                            </span>
                          ) : null}
                        </h3>
                        {group.sublabel ? (
                          <p className="mt-0.5 text-[11px] text-muted">
                            {group.sublabel}
                            {staged
                              ? " · commits on Complete pick"
                              : !failed && group.items.length > 1
                                ? " · missing any line fails this whole pack"
                                : ""}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  <ul className="space-y-2 text-sm">
                    {group.items.map((item) =>
                      renderLine(
                        item,
                        packLabelForAction,
                        group.key !== "all" && group.key !== "unassigned"
                          ? group.key
                          : undefined,
                      ),
                    )}
                  </ul>
                </section>
              );
            })}
          </div>

          {allDone ? (
            <p className="mt-4 text-xs font-medium text-sage">
              All open lines complete — finish below
            </p>
          ) : phase === "PICKING" && remaining.length > 0 ? (
            <p className="mt-4 text-xs text-muted">
              {remaining.length} line{remaining.length === 1 ? "" : "s"} still
              open — pick them, or stage Can’t pick on that pack first.
            </p>
          ) : phase === "PACKING" ? (
            <p className="mt-4 text-xs text-muted">
              Pack picked lines, then fail packs with unpicked stock before
              completing.
            </p>
          ) : null}

          <Button
            size="sm"
            className="mt-3"
            disabled={!canComplete}
            loading={busy === "complete"}
            onClick={onComplete}
          >
            {phase === "PICKING" ? "Complete pick" : "Complete pack"}
          </Button>
        </>
      )}
    </Panel>
  );
}
