"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type {
  CustomerOrder,
  OrderEligibility,
  ReturnReason,
  SupportTicket,
  SupportTicketCategory,
} from "@/lib/customer-api";
import {
  cancelMyOrder,
  cancelReturnTicket,
  createOrderSupportTicket,
  fetchOrderEligibility,
  fetchOrderSupportTickets,
} from "@/lib/customer-api";
import { formatINR } from "@/lib/format";
import {
  addOrderAction,
  canCancelOrder,
  canReturnOrder,
  canReviewOrder,
  hasOrderAction,
  listOrderActions,
  type OrderActionRecord,
} from "@/lib/order-actions";
import { getRefundCopy } from "@/lib/mock-tracking";
import { toast } from "@/components/toast-host";
import { BusyContent } from "@/components/loader";
import Modal from "@/components/modal";
import { SelectField } from "@/components/select-field";
import { useAuthStore } from "@/store/auth";
import {
  hasVerifiedEmail,
  profileAddEmailHref,
} from "@/lib/contact";
import Link from "next/link";

type OrderActionsPanelProps = {
  order: CustomerOrder;
  compact?: boolean;
  onAction?: () => void;
};

const RETURN_REASONS: { value: ReturnReason; label: string }[] = [
  { value: "WANT_EXCHANGE", label: "Prefer an exchange" },
  { value: "SIZE_FIT", label: "Size / fit" },
  { value: "DEFECT", label: "Defect / damage" },
  { value: "WRONG_ITEM", label: "Wrong item" },
  { value: "NOT_AS_DESCRIBED", label: "Not as described" },
  { value: "CHANGE_OF_MIND", label: "Changed my mind" },
];

const SUPPORT_CATEGORIES: {
  value: SupportTicketCategory;
  label: string;
}[] = [
  { value: "DELIVERY_ISSUE", label: "Delivery issue" },
  { value: "PAYMENT_ISSUE", label: "Payment & billing" },
  { value: "DAMAGED_ITEM", label: "Damaged item" },
  { value: "WRONG_ITEM", label: "Wrong item" },
];

const MAX_TICKET_PHOTOS = 3;
/** Keep under Nest attachment MaxLength (~1.8MB data URL). */
const MAX_PHOTO_BYTES = 1_200_000;

function ActionChip({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "done" | "warn";
}) {
  const cls =
    tone === "done"
      ? "bg-sage/15 text-sage"
      : tone === "warn"
        ? "bg-terracotta/10 text-terracotta"
        : "bg-cream-muted text-ink/70";
  return (
    <span
      className={`inline-flex px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.14em] ${cls}`}
    >
      {children}
    </span>
  );
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function capImageFiles(
  files: FileList | null,
  already: File[],
): File[] {
  if (!files?.length) return already;
  const incoming = Array.from(files).filter((f) => f.type.startsWith("image/"));
  if (!incoming.length) {
    toast("Choose an image (JPG or PNG)", "error");
    return already;
  }
  if (files.length > incoming.length) {
    toast("Only image files can be attached", "error");
  }
  const room = MAX_TICKET_PHOTOS - already.length;
  if (room <= 0) {
    toast(`You can attach up to ${MAX_TICKET_PHOTOS} photos`, "error");
    return already;
  }

  const keys = new Set(
    already.map((f) => `${f.name}:${f.size}:${f.lastModified}`),
  );
  const added: File[] = [];
  for (const f of incoming) {
    if (added.length >= room) {
      toast(`You can attach up to ${MAX_TICKET_PHOTOS} photos`, "error");
      break;
    }
    if (f.size > MAX_PHOTO_BYTES) {
      toast(`${f.name} is too large (max ~1.2MB)`, "error");
      continue;
    }
    const key = `${f.name}:${f.size}:${f.lastModified}`;
    if (keys.has(key)) {
      toast("That photo is already attached", "error");
      continue;
    }
    keys.add(key);
    added.push(f);
  }
  return added.length ? [...already, ...added] : already;
}

async function readAttachments(files: File[]) {
  const out: { name: string; contentType: string; dataUrl: string }[] = [];
  for (const file of files) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.readAsDataURL(file);
    });
    out.push({
      name: file.name,
      contentType: file.type,
      dataUrl,
    });
  }
  return out;
}

export default function OrderActionsPanel({
  order,
  compact = false,
  onAction,
}: OrderActionsPanelProps) {
  const authUser = useAuthStore((s) => s.user);
  const [localActions, setLocalActions] = useState<OrderActionRecord[]>(() =>
    listOrderActions(order.orderNumber),
  );
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [eligibility, setEligibility] = useState<OrderEligibility | null>(null);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [modal, setModal] = useState<
    null | "cancel" | "return" | "review" | "support"
  >(null);
  const [note, setNote] = useState("");
  const [returnReason, setReturnReason] = useState<ReturnReason>("SIZE_FIT");
  const [supportCategory, setSupportCategory] =
    useState<SupportTicketCategory>("DELIVERY_ISSUE");
  const [selectedItems, setSelectedItems] = useState<Record<string, number>>(
    {},
  );
  const [rating, setRating] = useState(5);
  const [productId, setProductId] = useState<string | undefined>(
    order.items[0]?.productId || undefined,
  );
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();
  const [pickedFiles, setPickedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);

  useEffect(() => {
    const urls = pickedFiles.map((f) => URL.createObjectURL(f));
    setPreviewUrls(urls);
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [pickedFiles]);

  function resetPhotoPicker() {
    setPickedFiles([]);
    if (fileRef.current) fileRef.current.value = "";
  }
  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    try {
      const [rows, elig] = await Promise.all([
        fetchOrderSupportTickets(order.orderNumber),
        fetchOrderEligibility(order.orderNumber).catch(() => null),
      ]);
      setTickets(rows);
      setEligibility(elig);
    } catch {
      setTickets([]);
    } finally {
      setLoadingTickets(false);
    }
  }, [order.orderNumber]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  function refreshLocal() {
    setLocalActions(listOrderActions(order.orderNumber));
  }

  const cancelled = order.status === "CANCELLED";
  const refund = getRefundCopy(order.refundStatus);
  // Ops auto-refund tickets are already covered by the refund chip — don't
  // dump raw REFUND_REQUEST OPEN/CLOSED badges on the list tile.
  const visibleTickets = tickets.filter((t) => t.type !== "REFUND_REQUEST");
  const reviewDone = hasOrderAction(
    order.orderNumber,
    "review_submitted",
    productId,
  );
  const showCancel =
    (eligibility?.canCancel ?? canCancelOrder(order.status)) && !cancelled;
  const showReturn =
    (eligibility?.canReturn ?? canReturnOrder(order.status)) && !cancelled;
  const showReview =
    canReviewOrder(order.status) &&
    !reviewDone &&
    order.items.some((i) => i.productId);
  const returnByLabel = fmtDate(eligibility?.returnBy);

  if (
    compact &&
    !showCancel &&
    !showReturn &&
    !showReview &&
    !visibleTickets.length &&
    !refund &&
    !cancelled
  ) {
    return null;
  }

  async function submitCancel() {
    setPending(true);
    try {
      await cancelMyOrder(order.orderNumber, note.trim() || undefined);
      setModal(null);
      setNote("");
      toast(
        order.status === "PENDING_PAYMENT"
          ? "Order cancelled"
          : "Order cancelled — refund initiated",
        "success",
      );
      onAction?.();
      void loadTickets();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not cancel", "error");
    } finally {
      setPending(false);
    }
  }

  async function cancelReturn(ticketId: string) {
    setPending(true);
    try {
      await cancelReturnTicket(ticketId);
      toast("Return cancelled", "success");
      onAction?.();
      void loadTickets();
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not cancel return",
        "error",
      );
    } finally {
      setPending(false);
    }
  }

  function guardEmail(): boolean {
    if (hasVerifiedEmail(authUser)) return true;
    toast(
      "Add a verified email in Account → Profile for support and returns",
      "error",
    );
    return false;
  }

  async function submitReturn() {
    if (!guardEmail()) return;
    const items = Object.entries(selectedItems)
      .filter(([, qty]) => qty > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
    if (!items.length) {
      toast("Select at least one item to return", "error");
      return;
    }
    if (!note.trim() || note.trim().length < 3) {
      toast("Please add a short note", "error");
      return;
    }
    setPending(true);
    try {
      const attachments = await readAttachments(pickedFiles);
      await createOrderSupportTicket(order.orderNumber, {
        type: "RETURN",
        returnReason,
        message: note.trim(),
        items,
        attachments,
      });
      addOrderAction({
        kind: "return_requested",
        orderNumber: order.orderNumber,
        note: note.trim(),
      });
      setModal(null);
      setNote("");
      setSelectedItems({});
      resetPhotoPicker();
      refreshLocal();
      toast("Return request submitted", "success");
      onAction?.();
      void loadTickets();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not submit return", "error");
    } finally {
      setPending(false);
    }
  }

  async function submitSupport() {
    if (!guardEmail()) return;
    if (!note.trim() || note.trim().length < 3) {
      toast("Please describe the issue", "error");
      return;
    }
    setPending(true);
    try {
      const attachments = await readAttachments(pickedFiles);
      await createOrderSupportTicket(order.orderNumber, {
        type: "SUPPORT",
        category: supportCategory,
        message: note.trim(),
        attachments,
      });
      addOrderAction({
        kind: "support_ticket",
        orderNumber: order.orderNumber,
        note: note.trim(),
      });
      setModal(null);
      setNote("");
      resetPhotoPicker();
      refreshLocal();
      toast("Support ticket opened", "success");
      onAction?.();
      void loadTickets();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not open ticket", "error");
    } finally {
      setPending(false);
    }
  }

  async function submitReview() {
    if (!productId) return;
    addOrderAction({
      kind: "review_submitted",
      orderNumber: order.orderNumber,
      productId,
      rating,
      note: note.trim() || undefined,
    });
    setModal(null);
    setNote("");
    refreshLocal();
    toast("Thanks for your feedback", "success");
    onAction?.();
  }

  function openReturn() {
    if (!guardEmail()) return;
    const initial: Record<string, number> = {};
    for (const item of order.items) {
      if (item.id) initial[item.id] = item.quantity;
    }
    setSelectedItems(initial);
    setReturnReason("WANT_EXCHANGE");
    setNote("");
    resetPhotoPicker();
    setModal("return");
  }

  return (
    <div className={compact ? "mt-3 border-t border-line pt-3" : "mt-6"}>
      {!compact && (
        <div className="mb-3">
          <h3 className="font-serif text-lg text-ink">Order actions</h3>
          <p className="mt-1 text-xs text-muted">
            Cancel before packing. Raise a return within {eligibility?.returnWindowDays ?? 7} days
            of delivery
            {returnByLabel ? ` (by ${returnByLabel})` : ""}. After approval,
            ship back within {eligibility?.returnShipBackDays ?? 7} days —
            customer arranges return shipping.
          </p>
        </div>
      )}

      {!hasVerifiedEmail(authUser) ? (
        <div className="mb-4 border border-terracotta/25 bg-terracotta/[0.04] p-3">
          <p className="text-xs leading-relaxed text-ink/80">
            Support and returns need a verified email on your account. Status
            updates are emailed there (not the checkout email).
          </p>
          <Link
            href={profileAddEmailHref({
              next: `/account/orders/${order.orderNumber}`,
            })}
            className="mt-2 inline-block text-[11px] font-medium uppercase tracking-[0.12em] text-terracotta hover:underline"
          >
            Add email in Profile →
          </Link>
        </div>
      ) : null}

      {(cancelled || (!compact && refund) || reviewDone || visibleTickets.length > 0) && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {cancelled ? <ActionChip tone="warn">Cancelled</ActionChip> : null}
          {!compact && refund ? (
            <ActionChip tone={refund.tone}>
              {refund.label}
              {order.refundAmountPaise != null
                ? ` · ${formatINR(order.refundAmountPaise / 100)}`
                : ""}
            </ActionChip>
          ) : null}
          {reviewDone ? <ActionChip tone="done">Reviewed</ActionChip> : null}
          {visibleTickets.slice(0, 2).map((t) => (
            <ActionChip key={t.id}>
              {t.type === "RETURN"
                ? "Return"
                : t.type === "SUPPORT"
                  ? "Support"
                  : t.type || t.category}{" "}
              · {t.status.replace(/_/g, " ")}
            </ActionChip>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {showCancel ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
            onClick={() => setModal("cancel")}
          >
            Cancel order
          </button>
        ) : null}
        {showReturn ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
            onClick={openReturn}
          >
            Request return
          </button>
        ) : null}
        {tickets
          .filter(
            (t) =>
              t.type === "RETURN" &&
              ["OPEN", "IN_PROGRESS", "AWAITING_SHIPMENT"].includes(t.status) &&
              !t.receivedAt,
          )
          .slice(0, 1)
          .map((t) => (
            <button
              key={`cancel-${t.id}`}
              type="button"
              className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
              disabled={pending}
              onClick={() => void cancelReturn(t.id)}
            >
              Cancel return
            </button>
          ))}
        {showReview ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
            onClick={() => setModal("review")}
          >
            Leave review
          </button>
        ) : null}
        <button
          type="button"
          className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
          onClick={() => {
            if (!guardEmail()) return;
            setSupportCategory("DELIVERY_ISSUE");
            setNote("");
            resetPhotoPicker();
            setModal("support");
          }}
        >
          Raise ticket
        </button>
      </div>

      {loadingTickets ? (
        <p className="mt-3 text-xs text-muted">Loading support history…</p>
      ) : null}

      {tickets.some((t) => t.shipByAt && t.status === "AWAITING_SHIPMENT") ? (
        <p className="mt-3 text-xs text-terracotta">
          Keep the parcel ready — we arrange reverse pickup
          {tickets.find((t) => t.status === "AWAITING_SHIPMENT")?.returnLabelAwb
            ? ` (AWB ${tickets.find((t) => t.status === "AWAITING_SHIPMENT")?.returnLabelAwb})`
            : ""}
          . Ready by{" "}
          {fmtDate(
            tickets.find((t) => t.status === "AWAITING_SHIPMENT")?.shipByAt,
          )}
          .
        </p>
      ) : null}

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!pending) setModal(null);
        }}
        labelledBy="order-action-modal-title"
        panelClassName="w-full min-w-0 overflow-x-hidden p-5 sm:p-6"
      >
        <div
          className={`relative w-full min-w-0 space-y-4 ${
            pending ? "pointer-events-none opacity-60" : ""
          }`}
        >
          <h2
            id="order-action-modal-title"
            className="font-serif text-xl text-ink"
          >
            {modal === "cancel"
              ? "Cancel order"
              : modal === "return"
                ? "Request a return"
                : modal === "review"
                  ? "Leave a review"
                  : "Raise a support ticket"}
          </h2>
          <p className="text-sm text-muted">
            {modal === "cancel"
              ? order.status === "PENDING_PAYMENT"
                ? "This will cancel the unpaid order immediately."
                : "We'll cancel the order and refund to your original payment method."
              : modal === "return"
                ? `Raise a return within ${eligibility?.returnWindowDays ?? 7} days of delivery${
                    returnByLabel ? ` (by ${returnByLabel})` : ""
                  }. After approval, ship back within ${eligibility?.returnShipBackDays ?? 7} days — you arrange return shipping.`
                : modal === "review"
                  ? "Share how the piece worked for you."
                  : `About order ${order.orderNumber}. We'll reply in Account → Tickets.`}
          </p>

          {modal === "return" ? (
            <div className="space-y-3">
              <SelectField
                layout="stack"
                className="w-full"
                label="Reason"
                value={returnReason}
                onChange={(v) => setReturnReason(v as ReturnReason)}
                options={RETURN_REASONS}
              />
              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">
                  Items to return
                </p>
                <ul className="space-y-2">
                  {order.items.map((item, idx) => {
                    const id = item.id || `idx-${idx}`;
                    const qty = selectedItems[id] ?? 0;
                    return (
                      <li
                        key={id}
                        className="flex min-w-0 items-center justify-between gap-3 border border-line px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate">
                          {item.productName} · {item.size}
                        </span>
                        <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
                          Qty
                          <input
                            type="number"
                            min={0}
                            max={item.quantity}
                            value={qty}
                            disabled={!item.id}
                            onChange={(e) =>
                              setSelectedItems((s) => ({
                                ...s,
                                [id]: Math.max(
                                  0,
                                  Math.min(
                                    item.quantity,
                                    Number(e.target.value) || 0,
                                  ),
                                ),
                              }))
                            }
                            className="w-14 border border-line px-2 py-1 text-ink"
                          />
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {!order.items.some((i) => i.id) ? (
                  <p className="mt-2 text-xs text-terracotta">
                    Item ids unavailable — open the order detail and try again,
                    or contact support.
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {modal === "support" ? (
            <SelectField
              layout="stack"
              className="w-full"
              label="Topic"
              value={supportCategory}
              onChange={(v) =>
                setSupportCategory(v as SupportTicketCategory)
              }
              options={SUPPORT_CATEGORIES}
            />
          ) : null}

          {modal === "review" ? (
            <div className="space-y-3">
              <SelectField
                layout="stack"
                className="w-full"
                label="Product"
                value={productId || ""}
                onChange={(v) => setProductId(v || undefined)}
                options={order.items
                  .filter((i) => i.productId)
                  .map((i) => ({
                    value: i.productId as string,
                    label: i.productName,
                  }))}
              />
              <label className="block text-xs font-medium uppercase tracking-[0.12em] text-muted">
                Rating
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="mt-2 w-full"
                />
                <span className="mt-1 block text-sm normal-case tracking-normal text-ink">
                  {rating} / 5
                </span>
              </label>
            </div>
          ) : null}

          <label className="block min-w-0">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
              {modal === "cancel"
                ? "Reason for cancellation (optional)"
                : modal === "return"
                  ? "Notes"
                  : modal === "review"
                    ? "Comments (optional)"
                    : "Message"}
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              className="mt-2 min-h-[6rem] w-full min-w-0 resize-y border border-line bg-white px-3 py-2 text-sm text-ink"
            />
          </label>

          {(modal === "support" || modal === "return") && (
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
                Photos (optional, max {MAX_TICKET_PHOTOS})
              </p>
              <div className="flex flex-wrap gap-2">
                {pickedFiles.map((f, i) => (
                  <div
                    key={`${f.name}-${f.size}-${f.lastModified}`}
                    className="relative h-20 w-20 shrink-0 overflow-hidden border border-line bg-cream-muted"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrls[i]}
                      alt={f.name}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      disabled={pending}
                      className="absolute right-0.5 top-0.5 z-[1] flex h-5 w-5 items-center justify-center bg-ink/75 text-[11px] leading-none text-cream transition hover:bg-ink"
                      onClick={() =>
                        setPickedFiles((prev) =>
                          prev.filter((_, idx) => idx !== i),
                        )
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                {pickedFiles.length < MAX_TICKET_PHOTOS ? (
                  <label
                    className={`relative flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-line bg-white text-muted transition hover:border-terracotta hover:text-terracotta ${
                      pending ? "pointer-events-none opacity-50" : ""
                    }`}
                  >
                    <input
                      id={fileInputId}
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/*"
                      disabled={pending}
                      className="absolute inset-0 z-[1] h-full w-full cursor-pointer opacity-0"
                      onChange={(e) => {
                        const input = e.currentTarget;
                        const list = input.files;
                        setPickedFiles((prev) => capImageFiles(list, prev));
                        // Defer clear so the same file can be re-picked after remove
                        requestAnimationFrame(() => {
                          input.value = "";
                        });
                      }}
                    />
                    <svg
                      className="pointer-events-none h-5 w-5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 5v14M5 12h14"
                      />
                    </svg>
                    <span className="pointer-events-none text-[9px] uppercase tracking-[0.12em]">
                      Add
                    </span>
                  </label>
                ) : null}
              </div>
              <p className="text-[11px] text-muted">
                JPG or PNG · max ~1.2MB each
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={pending}
              className="px-3 py-2 text-xs uppercase tracking-[0.12em] text-muted"
              onClick={() => setModal(null)}
            >
              Close
            </button>
            <button
              type="button"
              disabled={pending}
              className="bg-terracotta px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-cream disabled:opacity-60"
              onClick={() => {
                if (modal === "cancel") void submitCancel();
                else if (modal === "return") void submitReturn();
                else if (modal === "review") void submitReview();
                else void submitSupport();
              }}
            >
              <BusyContent busy={pending} tone="light">
                {modal === "cancel"
                  ? "Confirm cancel"
                  : modal === "return"
                    ? "Submit return request"
                    : modal === "review"
                      ? "Submit review"
                      : "Submit ticket"}
              </BusyContent>
            </button>
          </div>
        </div>
      </Modal>

      {localActions.length > 0 && !compact ? (
        <ul className="mt-4 space-y-1 text-xs text-muted">
          {localActions.slice(0, 5).map((a, i) => (
            <li key={`${a.kind}-${i}`}>
              {a.kind.replace(/_/g, " ")} · {fmtDate(a.at)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
