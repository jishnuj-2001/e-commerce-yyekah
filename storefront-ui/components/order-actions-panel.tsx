"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CustomerOrder,
  OrderEligibility,
  ReturnReason,
  SupportTicket,
  SupportTicketCategory,
} from "@/lib/customer-api";
import {
  cancelMyOrder,
  createOrderSupportTicket,
  fetchOrderEligibility,
  fetchOrderSupportTickets,
} from "@/lib/customer-api";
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
  { value: "OTHER", label: "Something else" },
];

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

async function readAttachments(files: FileList | null) {
  if (!files?.length) return [];
  const picked = Array.from(files).slice(0, 3);
  const out: { name: string; contentType: string; dataUrl: string }[] = [];
  for (const file of picked) {
    if (!file.type.startsWith("image/")) continue;
    if (file.size > 400_000) {
      toast(`${file.name} is too large (max 400KB)`, "error");
      continue;
    }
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
    useState<SupportTicketCategory>("OTHER");
  const [selectedItems, setSelectedItems] = useState<Record<string, number>>(
    {},
  );
  const [rating, setRating] = useState(5);
  const [productId, setProductId] = useState<string | undefined>(
    order.items[0]?.productId || undefined,
  );
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [attachmentNames, setAttachmentNames] = useState<string[]>([]);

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
    !tickets.length &&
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

  function hasContactEmail() {
    if (hasVerifiedEmail(authUser)) return true;
    const orderEmail = order.email?.trim();
    return Boolean(orderEmail && orderEmail.includes("@"));
  }

  function guardEmail(): boolean {
    if (hasContactEmail()) return true;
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
      const attachments = await readAttachments(fileRef.current?.files ?? null);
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
      setAttachmentNames([]);
      if (fileRef.current) fileRef.current.value = "";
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
      const attachments = await readAttachments(fileRef.current?.files ?? null);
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
      setAttachmentNames([]);
      if (fileRef.current) fileRef.current.value = "";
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

      {!hasContactEmail() ? (
        <div className="mb-4 border border-terracotta/25 bg-terracotta/[0.04] p-3">
          <p className="text-xs leading-relaxed text-ink/80">
            Support and return replies are emailed. Add a verified email to your
            account to use these actions.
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

      {(cancelled || refund || reviewDone || tickets.length > 0) && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {cancelled ? <ActionChip tone="warn">Cancelled</ActionChip> : null}
          {refund ? (
            <ActionChip tone={refund.tone}>{refund.label}</ActionChip>
          ) : null}
          {reviewDone ? <ActionChip tone="done">Reviewed</ActionChip> : null}
          {tickets.slice(0, 3).map((t) => (
            <ActionChip key={t.id}>
              {t.type || t.category} · {t.status.replace(/_/g, " ")}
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
          Ship return by{" "}
          {fmtDate(
            tickets.find((t) => t.status === "AWAITING_SHIPMENT")?.shipByAt,
          )}
          . Customer arranges return shipping.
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
                  : "We'll reply in your Account → Support thread."}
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
                Photos (optional, max 3)
              </p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                tabIndex={-1}
                onChange={(e) =>
                  setAttachmentNames(
                    Array.from(e.target.files || [])
                      .slice(0, 3)
                      .map((f) => f.name),
                  )
                }
              />
              <button
                type="button"
                disabled={pending}
                className="inline-flex items-center border border-line bg-white px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-terracotta hover:text-terracotta"
                onClick={() => fileRef.current?.click()}
              >
                Choose photos
              </button>
              {attachmentNames.length ? (
                <p className="text-xs text-muted">
                  {attachmentNames.join(", ")}
                </p>
              ) : (
                <p className="text-[11px] text-muted">
                  JPG or PNG · up to 400KB each
                </p>
              )}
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
