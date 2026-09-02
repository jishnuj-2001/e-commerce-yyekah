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
  createProductReview,
  fetchBootstrap,
  fetchOrderEligibility,
  fetchOrderSupportTickets,
  submitSelfShipTracking,
  uploadReviewImages,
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

/** Stages where a customer might still look for cancel. */
const CANCEL_EXPECT_STATUSES = new Set([
  "PENDING_PAYMENT",
  "PAID",
  "CONFIRMED",
  "CANCEL_REQUESTED",
]);

type OrderActionsPanelProps = {
  order: CustomerOrder;
  compact?: boolean;
  onAction?: () => void;
  /** When false, hide Leave review (from storefront bootstrap). */
  reviewsEnabled?: boolean;
};

const RETURN_REASONS: { value: ReturnReason; label: string }[] = [
  { value: "SIZE_FIT", label: "Size / fit" },
  { value: "DEFECT", label: "Defect / damage" },
  { value: "WRONG_ITEM", label: "Wrong item" },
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
        ? "bg-ink/10 text-ink"
        : "bg-paper-muted text-ink/70";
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
  reviewsEnabled: reviewsEnabledProp,
}: OrderActionsPanelProps) {
  const authUser = useAuthStore((s) => s.user);
  const [localActions, setLocalActions] = useState<OrderActionRecord[]>(() =>
    listOrderActions(order.orderNumber),
  );
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [eligibility, setEligibility] = useState<OrderEligibility | null>(null);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [reviewsEnabledBoot, setReviewsEnabledBoot] = useState(true);
  const reviewsEnabled = reviewsEnabledProp ?? reviewsEnabledBoot;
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
  const [selfShipTracking, setSelfShipTracking] = useState("");
  const [selfShipPending, setSelfShipPending] = useState(false);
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

  useEffect(() => {
    if (reviewsEnabledProp !== undefined) return;
    void fetchBootstrap()
      .then((boot) => {
        setReviewsEnabledBoot(boot?.reviewsEnabled !== false);
      })
      .catch(() => {
        setReviewsEnabledBoot(true);
      });
  }, [reviewsEnabledProp]);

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

  const canCancel =
    !cancelled && (eligibility?.canCancel ?? canCancelOrder(order.status));
  const canReturn =
    !cancelled && (eligibility?.canReturn ?? canReturnOrder(order.status));
  const cancelReason = eligibility?.canCancelReason ?? null;
  const returnReasonMsg = eligibility?.canReturnReason ?? null;
  const cancelPending =
    eligibility?.cancelPending || order.status === "CANCEL_REQUESTED";
  const returnPending = eligibility?.returnPending ?? false;
  const refundPending =
    eligibility?.refundPending ||
    order.refundStatus === "PENDING" ||
    order.refundStatus === "PROCESSING";

  // Enabled primary CTAs — never both cancel and return together.
  const showCancelEnabled = canCancel;
  const showReturnEnabled = canReturn && !canCancel;
  // Disabled + reason when user might still expect the action.
  const showCancelDisabled =
    !canCancel &&
    Boolean(cancelReason) &&
    (CANCEL_EXPECT_STATUSES.has(order.status) || Boolean(cancelPending));
  const showReturnDisabled =
    !canReturn &&
    Boolean(returnReasonMsg) &&
    (order.status === "DELIVERED" || Boolean(returnPending));
  const showCancel = showCancelEnabled || showCancelDisabled;
  const showReturn =
    (showReturnEnabled || showReturnDisabled) && !showCancelEnabled;

  const cancelRequiresSupport =
    eligibility?.cancelRequiresSupport ??
    order.status !== "PENDING_PAYMENT";
  const freeReasons = eligibility?.freeReturnReasons ?? [];
  const reverseFeeMinor = eligibility?.reversePickupFeeMinor ?? 0;
  const reverseMode = eligibility?.reverseMode ?? "RVP";
  const returnFeeApplies =
    reverseFeeMinor > 0 && !freeReasons.includes(returnReason);
  const returnFeeLabel = returnFeeApplies
    ? formatINR(reverseFeeMinor / 100)
    : null;

  const showReview =
    reviewsEnabled !== false &&
    canReviewOrder(order.status) &&
    !reviewDone &&
    order.items.some((i) => i.productId);
  const returnByLabel = fmtDate(eligibility?.returnBy);
  const selfShipTicket =
    tickets.find(
      (t) =>
        t.type === "RETURN" &&
        t.status === "AWAITING_SHIPMENT" &&
        (t.returnLabelAwb?.startsWith("SELF-") || reverseMode === "SELF_SHIP"),
    ) ?? null;

  if (
    compact &&
    !showCancel &&
    !showReturn &&
    !showReview &&
    !visibleTickets.length &&
    !refund &&
    !cancelled &&
    !cancelPending &&
    !returnPending &&
    !refundPending
  ) {
    return null;
  }

  async function submitSelfShip() {
    if (!selfShipTicket) return;
    const trackingNumber = selfShipTracking.trim();
    if (trackingNumber.length < 4) {
      toast("Enter a valid tracking number", "error");
      return;
    }
    setSelfShipPending(true);
    try {
      await submitSelfShipTracking(selfShipTicket.id, trackingNumber);
      setSelfShipTracking("");
      toast("Tracking submitted", "success");
      onAction?.();
      void loadTickets();
    } catch (e) {
      toast(
        e instanceof Error ? e.message : "Could not submit tracking",
        "error",
      );
    } finally {
      setSelfShipPending(false);
    }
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
          : "Cancel requested",
        "success",
      );
      addOrderAction({
        kind: "cancel_requested",
        orderNumber: order.orderNumber,
        note: note.trim() || undefined,
      });
      refreshLocal();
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
    const photosRequired =
      returnReason === "DEFECT" || returnReason === "WRONG_ITEM";
    if (photosRequired && pickedFiles.length < 1) {
      toast("Add at least one photo for defect or wrong item", "error");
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
    if (!guardEmail()) return;
    const text = note.trim();
    if (text.length < 3) {
      toast("Please write a short review", "error");
      return;
    }
    setPending(true);
    try {
      let images: { url: string; alt?: string }[] = [];
      if (pickedFiles.length) {
        images = await uploadReviewImages(pickedFiles);
      }
      await createProductReview(productId, {
        rating,
        body: text,
        orderNumber: order.orderNumber,
        images: images.length ? images : undefined,
      });
      addOrderAction({
        kind: "review_submitted",
        orderNumber: order.orderNumber,
        productId,
        rating,
        note: text || undefined,
      });
      setModal(null);
      setNote("");
      resetPhotoPicker();
      refreshLocal();
      toast(
        pickedFiles.length > 0 && images.length === 0
          ? "Review saved (photos could not be uploaded)"
          : "Thanks for your feedback",
        "success",
      );
      onAction?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not submit review", "error");
    } finally {
      setPending(false);
    }
  }

  function openReturn() {
    if (!guardEmail()) return;
    const initial: Record<string, number> = {};
    for (const item of order.items) {
      if (item.id) initial[item.id] = item.quantity;
    }
    setSelectedItems(initial);
    setReturnReason("SIZE_FIT");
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
            Cancel before packing
            {cancelRequiresSupport
              ? " — Support confirms, Finance refunds"
              : ""}
            . Raise a return within{" "}
            {eligibility?.returnWindowDays != null
              ? `${eligibility.returnWindowDays} day${eligibility.returnWindowDays === 1 ? "" : "s"}`
              : "the return window"}{" "}
            of delivery
            {returnByLabel ? ` (by ${returnByLabel})` : ""}.
            {reverseMode === "SELF_SHIP"
              ? " After approval, ship the parcel back yourself."
              : reverseMode === "RVP"
                ? " After approval, we arrange reverse pickup."
                : ""}
          </p>
        </div>
      )}

      {!hasVerifiedEmail(authUser) ? (
        <div className="mb-4 border border-ink/25 bg-ink/[0.04] p-3">
          <p className="text-xs leading-relaxed text-ink/80">
            Support and returns need a verified email on your account. Status
            updates are emailed there (not the checkout email).
          </p>
          <Link
            href={profileAddEmailHref({
              next: `/account/orders/${order.orderNumber}`,
            })}
            className="mt-2 inline-block text-[11px] font-medium uppercase tracking-[0.12em] text-ink hover:underline"
          >
            Add email in Profile →
          </Link>
        </div>
      ) : null}

      {(cancelled ||
        cancelPending ||
        returnPending ||
        refundPending ||
        (!compact && refund) ||
        reviewDone ||
        visibleTickets.length > 0) && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {cancelled ? <ActionChip tone="warn">Cancelled</ActionChip> : null}
          {cancelPending && !cancelled ? (
            <ActionChip tone="warn">Cancel pending</ActionChip>
          ) : null}
          {returnPending ? (
            <ActionChip>Return in progress</ActionChip>
          ) : null}
          {refundPending && !refund ? (
            <ActionChip tone="warn">Refund pending</ActionChip>
          ) : null}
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
            <Link
              key={t.id}
              href={`/account?tab=support&ticket=${encodeURIComponent(t.id)}`}
              className="inline-flex"
            >
              <ActionChip>
                {t.type === "RETURN"
                  ? "Return"
                  : t.category === "CANCEL_ORDER"
                    ? "Cancel"
                    : t.type === "SUPPORT"
                      ? "Support"
                      : t.type || t.category}{" "}
                · {t.status.replace(/_/g, " ")}
              </ActionChip>
            </Link>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {showCancelEnabled ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={() => setModal("cancel")}
          >
            {cancelRequiresSupport ? "Request cancellation" : "Cancel order"}
          </button>
        ) : showCancelDisabled ? (
          <button
            type="button"
            disabled
            title={cancelReason || undefined}
            className="cursor-not-allowed border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink/35"
          >
            Cancel order
          </button>
        ) : null}
        {showCancelDisabled && cancelReason ? (
          <p className="w-full text-[11px] text-muted">{cancelReason}</p>
        ) : null}
        {showReturnEnabled ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={openReturn}
          >
            Request return
          </button>
        ) : showReturn && showReturnDisabled ? (
          <button
            type="button"
            disabled
            title={returnReasonMsg || undefined}
            className="cursor-not-allowed border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink/35"
          >
            Request return
          </button>
        ) : null}
        {showReturn && showReturnDisabled && returnReasonMsg ? (
          <p className="w-full text-[11px] text-muted">{returnReasonMsg}</p>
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
              className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
              disabled={pending}
              onClick={() => void cancelReturn(t.id)}
            >
              Cancel return
            </button>
          ))}
        {showReview ? (
          <button
            type="button"
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={() => {
              resetPhotoPicker();
              setNote("");
              setModal("review");
            }}
          >
            Leave review
          </button>
        ) : null}
        <button
          type="button"
          className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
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
        <p className="mt-3 text-xs text-ink">
          Keep the parcel ready
          {reverseMode === "SELF_SHIP" ||
          tickets
            .find((t) => t.status === "AWAITING_SHIPMENT")
            ?.returnLabelAwb?.startsWith("SELF-")
            ? " to ship back"
            : " — we arrange reverse pickup"}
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

      {selfShipTicket ? (
        <div className="mt-3 space-y-2 border border-line bg-paper-muted/40 px-3 py-3">
          <label className="block">
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink/40">
              Courier tracking number
            </span>
            <input
              type="text"
              value={selfShipTracking}
              onChange={(e) => setSelfShipTracking(e.target.value)}
              disabled={selfShipPending || pending}
              placeholder="e.g. courier AWB"
              className="mt-2 w-full border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-ink disabled:opacity-60"
            />
          </label>
          <button
            type="button"
            disabled={
              selfShipPending ||
              pending ||
              selfShipTracking.trim().length < 4
            }
            className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => void submitSelfShip()}
          >
            <BusyContent busy={selfShipPending} spinnerClassName="h-3.5 w-3.5">
              Submit courier tracking
            </BusyContent>
          </button>
        </div>
      ) : null}

      {!compact ? (
        <p className="mt-3 text-[11px] text-muted">
          <Link
            href={
              visibleTickets[0]
                ? `/account?tab=support&ticket=${encodeURIComponent(visibleTickets[0].id)}`
                : "/account?tab=support"
            }
            className="font-medium uppercase tracking-[0.12em] text-ink/55 transition hover:text-ink"
          >
            Help & tickets →
          </Link>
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
              ? cancelRequiresSupport
                ? "Request cancellation"
                : "Cancel order"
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
                : "Support will confirm the cancellation, then Finance processes your refund to the original payment method."
              : modal === "return"
                ? [
                    `Raise a return within ${
                      eligibility?.returnWindowDays != null
                        ? `${eligibility.returnWindowDays} day${eligibility.returnWindowDays === 1 ? "" : "s"}`
                        : "the return window"
                    } of delivery${
                      returnByLabel ? ` (by ${returnByLabel})` : ""
                    }.`,
                    reverseMode === "SELF_SHIP"
                      ? `After approval, ship back within ${
                          eligibility?.returnShipBackDays ?? 7
                        } days — you arrange return shipping.`
                      : reverseMode === "RVP"
                        ? `After approval, we arrange reverse pickup. Keep the parcel ready within ${
                            eligibility?.returnShipBackDays ?? 7
                          } days.`
                        : "",
                  ]
                    .filter(Boolean)
                    .join(" ")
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
              {returnFeeLabel ? (
                <p className="text-xs text-ink/70">
                  Reverse pickup fee of {returnFeeLabel} applies for this
                  reason
                  {reverseMode === "SELF_SHIP"
                    ? " (self-ship may still incur courier charges)."
                    : "."}
                </p>
              ) : (
                <p className="text-xs text-ink/55">
                  No reverse pickup fee — size/fit, defect, and wrong item
                  returns are free.
                </p>
              )}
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
                  <p className="mt-2 text-xs text-ink">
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
                    ? "Comments"
                    : "Message"}
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              className="mt-2 min-h-[6rem] w-full min-w-0 resize-y border border-line bg-white px-3 py-2 text-sm text-ink"
            />
          </label>

          {(modal === "support" || modal === "return" || modal === "review") && (
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">
                {modal === "review"
                  ? `Photos (optional, max ${MAX_TICKET_PHOTOS})`
                  : modal === "return"
                  ? returnReason === "DEFECT" || returnReason === "WRONG_ITEM"
                    ? `Photos (required for defect / wrong item, max ${MAX_TICKET_PHOTOS})`
                    : `Photos (optional for size/fit, max ${MAX_TICKET_PHOTOS})`
                  : `Photos (optional, max ${MAX_TICKET_PHOTOS})`}
              </p>
              <div className="flex flex-wrap gap-2">
                {pickedFiles.map((f, i) => (
                  <div
                    key={`${f.name}-${f.size}-${f.lastModified}`}
                    className="relative h-20 w-20 shrink-0 overflow-hidden border border-line bg-paper-muted"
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
                      className="absolute right-0.5 top-0.5 z-[1] flex h-5 w-5 items-center justify-center bg-ink/75 text-[11px] leading-none text-white transition hover:bg-ink"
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
                    className={`relative flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-line bg-white text-muted transition hover:border-ink hover:text-ink ${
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

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={pending}
              className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted transition hover:text-ink disabled:opacity-60"
              onClick={() => setModal(null)}
            >
              Close
            </button>
            <button
              type="button"
              disabled={pending}
              className="btn-modal-primary"
              onClick={() => {
                if (modal === "cancel") void submitCancel();
                else if (modal === "return") void submitReturn();
                else if (modal === "review") void submitReview();
                else void submitSupport();
              }}
            >
              <BusyContent busy={pending} tone="light">
                {modal === "cancel"
                  ? cancelRequiresSupport
                    ? "Submit request"
                    : "Confirm cancel"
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
