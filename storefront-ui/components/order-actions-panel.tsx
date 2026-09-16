"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import Link from "next/link";
import type {
  CustomerOrder,
  OrderEligibility,
  ReturnReason,
  SupportTicket,
} from "@/lib/customer-api";
import {
  cancelMyOrder,
  cancelReturnTicket,
  createOrderSupportTicket,
  createProductReview,
  fetchReviewedProductIds,
  fetchBootstrap,
  fetchOrderEligibility,
  fetchOrderSupportTickets,
  submitSelfShipTracking,
  uploadReviewImages,
  uploadCustomerAttachments,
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
import {
  DisplayNameField,
  saveDisplayName,
} from "@/components/display-name-field";
import Modal from "@/components/modal";
import { useAuthStore } from "@/store/auth";
import {
  CANCEL_CONFIRM_PAID,
  CANCEL_CONFIRM_UNPAID,
  CANCEL_RETURN_CONFIRM,
  customerCanCancelReturn,
  isReturnNotApproved,
  returnConfirmLines,
  ticketKindLabel,
  ticketStatusLabel,
} from "@/lib/support-labels";
import {
  hasVerifiedEmail,
  profileAddEmailHref,
} from "@/lib/contact";
import {
  CUSTOMER_IMAGE_ACCEPT,
  CUSTOMER_IMAGE_MAX_BYTES,
  CUSTOMER_IMAGE_MAX_COUNT,
  CUSTOMER_IMAGE_MAX_MB,
  customerImageMaxLabel,
  isAllowedCustomerImage,
} from "@/lib/customer-upload";
import {
  deliveredActionLines,
  failedMerchandise,
} from "@/lib/money-back";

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
  extraActions?: React.ReactNode;
};

const RETURN_REASONS: { value: ReturnReason; label: string }[] = [
  { value: "SIZE_FIT", label: "Size / fit" },
  { value: "DEFECT", label: "Defect / damage" },
  { value: "WRONG_ITEM", label: "Wrong item" },
];

const RETURN_REASON_POLICY: Partial<Record<ReturnReason, string>> = {
  SIZE_FIT:
    "We do not exchange. Return this piece for a refund, then buy a different size as a new order. Editions are not remade.",
  DEFECT:
    "Photos required. After we receive and inspect the piece, we refund to the original payment method. We do not exchange.",
  WRONG_ITEM:
    "Photos required. After inspection we refund. Buy the piece you wanted as a new order — we do not exchange.",
};

const MAX_TICKET_PHOTOS = CUSTOMER_IMAGE_MAX_COUNT;
const MAX_PHOTO_BYTES = CUSTOMER_IMAGE_MAX_BYTES;

function ActionChip({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "done" | "warn";
}) {
  const cls =
    tone === "done"
      ? "bg-[color:var(--sage)]/15 text-[color:var(--sage-deep)]"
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
  const incoming = Array.from(files).filter((f) => isAllowedCustomerImage(f));
  if (!incoming.length) {
    toast("Choose an image (JPG, PNG, or WebP)", "error");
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
      toast(`${f.name} is too large (max ${CUSTOMER_IMAGE_MAX_MB}MB)`, "error");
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
  return uploadCustomerAttachments(files);
}

type ActionLine = {
  id: string;
  productId?: string | null;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
};

function uniqueProducts(lines: ActionLine[]): ActionLine[] {
  const seen = new Set<string>();
  const out: ActionLine[] = [];
  for (const line of lines) {
    const id = line.productId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(line);
  }
  return out;
}

function PhotoPicker({
  fileInputId,
  fileRef,
  pickedFiles,
  previewUrls,
  pending,
  onAdd,
  onRemove,
}: {
  fileInputId: string;
  fileRef: RefObject<HTMLInputElement>;
  pickedFiles: File[];
  previewUrls: string[];
  pending: boolean;
  onAdd: (list: FileList | null) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {pickedFiles.map((f, i) => (
          <div
            key={`${f.name}-${f.size}-${f.lastModified}`}
            className="relative h-20 w-20 shrink-0 overflow-hidden bg-paper-muted"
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
              onClick={() => onRemove(i)}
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
              accept={CUSTOMER_IMAGE_ACCEPT}
              disabled={pending}
              className="absolute inset-0 z-[1] h-full w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const input = e.currentTarget;
                onAdd(input.files);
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
      <p className="text-[11px] text-muted">{customerImageMaxLabel()}</p>
    </div>
  );
}

export default function OrderActionsPanel({
  order,
  compact = false,
  onAction,
  reviewsEnabled: reviewsEnabledProp,
  extraActions,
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
  const [modal, setModal] = useState<null | "cancel" | "return" | "review">(
    null,
  );
  const [formStep, setFormStep] = useState<1 | 2>(1);
  const [reviewedIds, setReviewedIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [returnReason, setReturnReason] = useState<ReturnReason>("SIZE_FIT");
  const [selectedItems, setSelectedItems] = useState<Record<string, number>>(
    {},
  );
  const [rating, setRating] = useState(5);
  const [productId, setProductId] = useState<string | undefined>(
    order.items[0]?.productId || undefined,
  );
  const [pending, setPending] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState("");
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
    if (compact) {
      try {
        const elig = await fetchOrderEligibility(order.orderNumber).catch(
          () => null,
        );
        setEligibility(elig);
      } finally {
        setLoadingTickets(false);
      }
      return;
    }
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
  }, [order.orderNumber, compact]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (!modal) setFormStep(1);
  }, [modal]);

  useEffect(() => {
    void fetchReviewedProductIds()
      .then(setReviewedIds)
      .catch(() => {});
  }, [order.orderNumber]);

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
  const actionLines = deliveredActionLines(order);
  const failedLines = failedMerchandise(order);
  const reviewProducts = uniqueProducts(actionLines);
  const pendingReviewProducts = reviewProducts.filter((p) => {
    const id = p.productId ?? undefined;
    if (!id) return false;
    if (reviewedIds.includes(id)) return false;
    return !hasOrderAction(order.orderNumber, "review_submitted", id);
  });
  const allReviewsDone =
    reviewProducts.length > 0 && pendingReviewProducts.length === 0;

  const showCancelEnabled = canCancel;
  const showReturnEnabled = canReturn && !canCancel && actionLines.length > 0;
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
    pendingReviewProducts.length > 0;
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
    !extraActions &&
    !showCancel &&
    !showReturn &&
    !showReview &&
    !visibleTickets.length &&
    !refund &&
    !cancelPending &&
    !returnPending &&
    !refundPending
  ) {
    return null;
  }

  async function submitSelfShip() {
    if (!selfShipTicket) return;
    const trackingNumber = selfShipTracking.trim();
    if (trackingNumber.length < 5) {
      toast("Enter a valid tracking number (at least 5 characters)", "error");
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
    if (!order.items.length) {
      toast("This order has no products to cancel", "error");
      return;
    }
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
    if (!window.confirm(CANCEL_RETURN_CONFIRM)) return;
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

  async function submitReview() {
    if (!productId) return;
    if (!guardEmail()) return;
    const text = note.trim();
    if (text.length < 3) {
      toast("Please write a short review", "error");
      return;
    }
    if (!authUser?.name?.trim()) {
      const saved = await saveDisplayName(displayNameDraft);
      if (!saved) return;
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
      setReviewedIds((ids) =>
        ids.includes(productId) ? ids : [...ids, productId],
      );
      refreshLocal();
      const nextReviewed = new Set([...reviewedIds, productId]);
      const remaining = uniqueProducts(actionLines).filter((p) => {
        const id = p.productId ?? undefined;
        if (!id || nextReviewed.has(id)) return false;
        return !hasOrderAction(order.orderNumber, "review_submitted", id);
      });
      setNote("");
      resetPhotoPicker();
      setRating(5);
      const more = remaining[0]?.productId;
      if (more) {
        setProductId(more);
        toast(
          pickedFiles.length > 0 && images.length === 0
            ? "Saved (photos could not be uploaded). Review the next piece."
            : "Saved — review the next piece when you’re ready",
          "success",
        );
      } else {
        setModal(null);
        toast(
          pickedFiles.length > 0 && images.length === 0
            ? "Review saved (photos could not be uploaded)"
            : "Thanks for your feedback",
          "success",
        );
      }
      onAction?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not submit review", "error");
    } finally {
      setPending(false);
    }
  }

  function openReturn() {
    if (!guardEmail()) return;
    if (!actionLines.length) {
      toast("Failed packs are already refunded — nothing to return", "error");
      return;
    }
    const initial: Record<string, number> = {};
    for (const item of actionLines) {
      initial[item.id] = item.quantity;
    }
    setSelectedItems(initial);
    setReturnReason("SIZE_FIT");
    setNote("");
    resetPhotoPicker();
    setFormStep(1);
    setModal("return");
  }

  function openCancel() {
    setNote("");
    setFormStep(1);
    setModal("cancel");
  }

  function validateReturnForm(): boolean {
    if (!guardEmail()) return false;
    if (!Object.values(selectedItems).some((q) => q > 0)) {
      toast("Select at least one item to return", "error");
      return false;
    }
    if (!note.trim() || note.trim().length < 3) {
      toast("Please add a short note", "error");
      return false;
    }
    const photosRequired =
      returnReason === "DEFECT" || returnReason === "WRONG_ITEM";
    if (photosRequired && pickedFiles.length < 1) {
      toast("Add at least one photo for defect or wrong item", "error");
      return false;
    }
    return true;
  }

  function openReview() {
    if (!guardEmail()) return;
    const first = pendingReviewProducts[0];
    if (!first?.productId) {
      toast("Nothing left to review on this order", "error");
      return;
    }
    setProductId(first.productId);
    setRating(5);
    setNote("");
    setDisplayNameDraft(authUser?.name?.trim() || "");
    resetPhotoPicker();
    setModal("review");
  }

  return (
    <div className={compact ? "border-t border-ink/10 px-4 py-3 sm:px-5" : ""}>
      {!compact && (
        <div className="mb-3">
          <h3 className="font-serif text-lg text-ink">Order actions</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted sm:hidden">
            Return within{" "}
            {eligibility?.returnWindowDays != null
              ? `${eligibility.returnWindowDays} days`
              : "the return window"}{" "}
            of delivery
            {returnByLabel ? ` (by ${returnByLabel})` : ""}. Unused, tags on.
            Refund only — no exchange.
          </p>
          <p className="mt-1 hidden text-xs text-muted sm:block">
            Cancel before packing
            {cancelRequiresSupport
              ? " — we confirm it hasn’t left, then refund"
              : ""}
            . Raise a return within{" "}
            {eligibility?.returnWindowDays != null
              ? `${eligibility.returnWindowDays} day${eligibility.returnWindowDays === 1 ? "" : "s"}`
              : "the return window"}{" "}
            of delivery
            {returnByLabel ? ` (by ${returnByLabel})` : ""}. Unused, tags on,
            packed as delivered.
            {reverseMode === "SELF_SHIP"
              ? " After we approve, ship it back and add tracking from your account."
              : reverseMode === "RVP"
                ? " After we approve, we collect from the delivery address."
                : ""}{" "}
            We refund — we do not exchange.
          </p>
        </div>
      )}

      {!hasVerifiedEmail(authUser) ? (
        <div className="mb-4 border border-ink/25 bg-ink/[0.04] p-3">
          <p className="text-xs leading-relaxed text-ink/80">
            Returns and cancellations need a verified email on your account.
            Status updates are emailed there (not the checkout email).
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
        allReviewsDone ||
        visibleTickets.length > 0) && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {cancelled && !compact ? (
            <ActionChip tone="warn">Cancelled</ActionChip>
          ) : null}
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
          {allReviewsDone ? <ActionChip tone="done">Reviewed</ActionChip> : null}
          {visibleTickets.slice(0, 2).map((t) => (
            <Link
              key={t.id}
              href={`/account?tab=support&ticket=${encodeURIComponent(t.id)}`}
              className="inline-flex"
            >
              <ActionChip>
                {isReturnNotApproved(t)
                  ? "Return not approved"
                  : `${ticketKindLabel(t)} · ${ticketStatusLabel(t.status)}`}
              </ActionChip>
            </Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {extraActions}
        {showCancelEnabled ? (
          <button
            type="button"
            className="min-h-11 border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={openCancel}
          >
            {cancelRequiresSupport ? "Request cancellation" : "Cancel order"}
          </button>
        ) : showCancelDisabled ? (
          <button
            type="button"
            disabled
            title={cancelReason || undefined}
            className="min-h-11 cursor-not-allowed border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink/35"
          >
            Cancel order
          </button>
        ) : null}
        {showCancelDisabled && cancelReason ? (
          <p className="col-span-2 text-[11px] text-muted">{cancelReason}</p>
        ) : null}
        {showReturnEnabled ? (
          <button
            type="button"
            className="min-h-11 border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={openReturn}
          >
            Request return
          </button>
        ) : showReturn && showReturnDisabled ? (
          <button
            type="button"
            disabled
            title={returnReasonMsg || undefined}
            className="min-h-11 cursor-not-allowed border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink/35"
          >
            Request return
          </button>
        ) : null}
        {showReturn && showReturnDisabled && returnReasonMsg ? (
          <p className="col-span-2 text-[11px] text-muted">{returnReasonMsg}</p>
        ) : null}
        {tickets
          .filter((t) => customerCanCancelReturn(t))
          .slice(0, 1)
          .map((t) => (
            <button
              key={`cancel-${t.id}`}
              type="button"
              className="min-h-11 border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
              title={CANCEL_RETURN_CONFIRM}
              disabled={pending}
              onClick={() => void cancelReturn(t.id)}
            >
              Cancel return
            </button>
          ))}
        {showReview ? (
          <button
            type="button"
            className="min-h-11 border border-line px-3 py-2.5 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
            onClick={openReview}
          >
            Leave review
          </button>
        ) : null}
      </div>

      {loadingTickets && !compact ? (
        <p className="mt-3 text-xs text-muted">Loading…</p>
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
            ? ` (tracking ${tickets.find((t) => t.status === "AWAITING_SHIPMENT")?.returnLabelAwb})`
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
              placeholder="e.g. tracking number"
              className="mt-2 w-full border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-ink disabled:opacity-60"
            />
          </label>
          <button
            type="button"
            disabled={
              selfShipPending ||
              pending ||
              selfShipTracking.trim().length < 5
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

      <Modal
        open={modal !== null}
        onClose={() => {
          if (!pending) setModal(null);
        }}
        variant="drawer"
        labelledBy="order-action-modal-title"
        panelClassName="max-sm:h-[min(88dvh,100%)]"
      >
        <div
          className={`flex h-full min-h-0 flex-col ${
            pending ? "pointer-events-none opacity-60" : ""
          }`}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
            <div className="min-w-0">
              <h2
                id="order-action-modal-title"
                className="font-serif text-2xl tracking-tight text-ink"
              >
                {modal === "cancel"
                  ? cancelRequiresSupport
                    ? "Request cancellation"
                    : "Cancel order"
                  : modal === "return"
                    ? "Request a return"
                    : "Leave a review"}
              </h2>
              <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-ink/40">
                {modal === "cancel"
                  ? formStep === 2
                    ? "Confirm"
                    : order.status === "PENDING_PAYMENT"
                      ? "Cancels immediately"
                      : "We confirm it hasn’t left"
                    : modal === "return"
                    ? formStep === 2
                      ? "Confirm"
                      : returnByLabel
                        ? `By ${returnByLabel}`
                        : "Delivered pieces only"
                    : pendingReviewProducts.length > 1
                      ? `Piece ${Math.max(1, pendingReviewProducts.findIndex((p) => p.productId === productId) + 1)} of ${pendingReviewProducts.length}`
                      : "This piece"}
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => setModal(null)}
              className="shrink-0 text-ink/40 transition hover:text-ink disabled:opacity-40"
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {modal === "cancel" ? (
              <div className="space-y-5 px-5 py-6">
                <div>
                  <p className="text-[11px] text-ink/45">
                    {formStep} of 2
                  </p>
                  <ol className="mt-2 flex gap-1.5" aria-label="Cancel progress">
                    {[1, 2].map((i) => (
                      <li
                        key={i}
                        aria-current={i === formStep ? "step" : undefined}
                        className={`h-1 flex-1 ${
                          i < formStep
                            ? "bg-[color:var(--sage)]"
                            : i === formStep
                              ? "bg-ink"
                              : "bg-ink/15"
                        }`}
                      />
                    ))}
                  </ol>
                </div>
                {formStep === 1 ? (
                  <label className="block">
                    <span className="field-label">
                      Reason for cancellation (optional)
                    </span>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={4}
                      className="input-field mt-2 min-h-[6rem] resize-y"
                    />
                  </label>
                ) : (
                  <ul className="space-y-3 text-sm leading-relaxed text-ink/70">
                    {order.status === "PENDING_PAYMENT" ? (
                      <li>{CANCEL_CONFIRM_UNPAID}</li>
                    ) : (
                      CANCEL_CONFIRM_PAID.map((line) => (
                        <li key={line}>{line}</li>
                      ))
                    )}
                  </ul>
                )}
              </div>
            ) : null}

            {modal === "return" ? (
              <>
                <div className="space-y-4 px-5 py-5">
                  <div>
                    <p className="text-[11px] text-ink/45">
                      {formStep} of 2
                    </p>
                    <ol className="mt-2 flex gap-1.5" aria-label="Return progress">
                      {[1, 2].map((i) => (
                        <li
                          key={i}
                          aria-current={i === formStep ? "step" : undefined}
                          className={`h-1 flex-1 ${
                            i < formStep
                              ? "bg-[color:var(--sage)]"
                              : i === formStep
                                ? "bg-ink"
                                : "bg-ink/15"
                          }`}
                        />
                      ))}
                    </ol>
                  </div>
                  {formStep === 2 ? (
                    <ul className="space-y-3 text-sm leading-relaxed text-ink/70">
                      {returnConfirmLines({
                        reverseMode,
                        returnShipBackDays: eligibility?.returnShipBackDays,
                        returnFeeLabel,
                      }).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {formStep === 1 && failedLines.length > 0 ? (
                    <p className="text-sm leading-relaxed text-ink/55">
                      {failedLines.length === 1
                        ? `${failedLines[0].productName} wasn’t available to ship — it’s refunded separately.`
                        : `${failedLines.map((l) => l.productName).join(", ")} weren’t available to ship — they’re refunded separately.`}
                    </p>
                  ) : null}
                  {formStep === 1 ? (
                  <div>
                    <p className="field-label mb-2">Reason</p>
                    <div className="flex flex-wrap gap-1.5">
                      {RETURN_REASONS.map((r) => {
                        const active = returnReason === r.value;
                        return (
                          <button
                            key={r.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setReturnReason(r.value)}
                            className={`border px-2.5 py-1.5 text-[11px] uppercase tracking-[0.12em] transition ${
                              active
                                ? "border-ink bg-ink text-white"
                                : "border-ink/15 text-ink/60 hover:border-ink/40 hover:text-ink"
                            }`}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>
                    {RETURN_REASON_POLICY[returnReason] ? (
                      <p className="mt-2 text-[12px] leading-relaxed text-ink/50">
                        {RETURN_REASON_POLICY[returnReason]}
                      </p>
                    ) : null}
                  </div>
                  ) : null}
                </div>
                {formStep === 1 ? (
                <ul className="divide-y divide-line border-y border-line">
                  {actionLines.map((item) => {
                    const qty = selectedItems[item.id] ?? 0;
                    return (
                      <li key={item.id} className="flex gap-3 px-5 py-4">
                        <span className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden bg-paper-muted">
                          {item.imageUrl ? (
                            <Image
                              src={item.imageUrl}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="72px"
                            />
                          ) : null}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <p className="truncate font-serif text-base text-ink">
                            {item.productName}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            Size {item.size}
                          </p>
                          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                            <div className="flex items-center border border-line">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                className="px-2.5 py-1 text-sm transition hover:bg-paper-muted disabled:opacity-30"
                                disabled={qty <= 0}
                                onClick={() =>
                                  setSelectedItems((s) => ({
                                    ...s,
                                    [item.id]: Math.max(0, (s[item.id] ?? 0) - 1),
                                  }))
                                }
                              >
                                −
                              </button>
                              <span className="min-w-[1.5rem] text-center text-sm tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                className="px-2.5 py-1 text-sm transition hover:bg-paper-muted disabled:opacity-30"
                                disabled={qty >= item.quantity}
                                onClick={() =>
                                  setSelectedItems((s) => ({
                                    ...s,
                                    [item.id]: Math.min(
                                      item.quantity,
                                      (s[item.id] ?? 0) + 1,
                                    ),
                                  }))
                                }
                              >
                                +
                              </button>
                            </div>
                            <p className="text-[11px] text-muted">
                              of {item.quantity}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                ) : null}
                {formStep === 1 ? (
                <div className="space-y-5 px-5 py-5">
                  <label className="block">
                    <span className="field-label">Notes</span>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={3}
                      className="input-field mt-2 min-h-[5rem] resize-y"
                    />
                  </label>
                  <div>
                    <p className="field-label">
                      {returnReason === "DEFECT" ||
                      returnReason === "WRONG_ITEM"
                        ? `Photos (required, max ${MAX_TICKET_PHOTOS})`
                        : `Photos (optional, max ${MAX_TICKET_PHOTOS})`}
                    </p>
                    <PhotoPicker
                      fileInputId={fileInputId}
                      fileRef={fileRef}
                      pickedFiles={pickedFiles}
                      previewUrls={previewUrls}
                      pending={pending}
                      onAdd={(list) =>
                        setPickedFiles((prev) => capImageFiles(list, prev))
                      }
                      onRemove={(i) =>
                        setPickedFiles((prev) =>
                          prev.filter((_, idx) => idx !== i),
                        )
                      }
                    />
                  </div>
                </div>
                ) : null}
              </>
            ) : null}

            {modal === "review" ? (
              (() => {
                const stepIndex = Math.max(
                  0,
                  pendingReviewProducts.findIndex((p) => p.productId === productId),
                );
                const current =
                  pendingReviewProducts[stepIndex] || pendingReviewProducts[0];
                const total = pendingReviewProducts.length;
                if (!current) return null;
                return (
              <>
                <div className="border-b border-line px-5 py-4">
                  {total > 1 ? (
                    <div className="mb-4">
                      <p className="text-[11px] text-ink/45">
                        One review per piece · {stepIndex + 1} of {total}
                      </p>
                      <ol className="mt-2 flex gap-1.5" aria-label="Review progress">
                        {pendingReviewProducts.map((item, i) => (
                          <li
                            key={item.productId || i}
                            aria-current={i === stepIndex ? "step" : undefined}
                            className={`h-1 flex-1 ${
                              i < stepIndex
                                ? "bg-[color:var(--sage)]"
                                : i === stepIndex
                                  ? "bg-ink"
                                  : "bg-ink/15"
                            }`}
                          />
                        ))}
                      </ol>
                    </div>
                  ) : (
                    <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-ink/40">
                      This piece
                    </p>
                  )}
                  <div className="flex gap-3">
                    <span className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden bg-paper-muted">
                      {current.imageUrl ? (
                        <Image
                          src={current.imageUrl}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="72px"
                        />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1 self-center">
                      <p className="font-serif text-lg leading-snug text-ink">
                        {current.productName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Size {current.size}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-5 px-5 py-5">
                  <div>
                    <p className="field-label">Rating</p>
                    <div className="mt-2 flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-label={`${n} star${n === 1 ? "" : "s"}`}
                          aria-pressed={rating === n}
                          onClick={() => setRating(n)}
                          className="p-1 text-ink transition hover:opacity-80"
                        >
                          <svg
                            className={`h-7 w-7 ${
                              n <= rating ? "text-ink" : "text-paper-deep"
                            }`}
                            viewBox="0 0 20 20"
                            fill="currentColor"
                          >
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        </button>
                      ))}
                      <span className="ml-2 text-sm tabular-nums text-ink/50">
                        {rating} / 5
                      </span>
                    </div>
                  </div>
                  <label className="block">
                    <span className="field-label">Comments</span>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={4}
                      className="input-field mt-2 min-h-[6rem] resize-y"
                    />
                  </label>
                  {!authUser?.name?.trim() ? (
                    <DisplayNameField
                      value={displayNameDraft}
                      onChange={setDisplayNameDraft}
                      id="review-display-name"
                    />
                  ) : null}
                  <div>
                    <p className="field-label">
                      Photos (optional, max {MAX_TICKET_PHOTOS})
                    </p>
                    <PhotoPicker
                      fileInputId={fileInputId}
                      fileRef={fileRef}
                      pickedFiles={pickedFiles}
                      previewUrls={previewUrls}
                      pending={pending}
                      onAdd={(list) =>
                        setPickedFiles((prev) => capImageFiles(list, prev))
                      }
                      onRemove={(i) =>
                        setPickedFiles((prev) =>
                          prev.filter((_, idx) => idx !== i),
                        )
                      }
                    />
                  </div>
                </div>
              </>
                );
              })()
            ) : null}
          </div>

          <div className="shrink-0 drawer-footer-glass px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            <div
              className={`modal-footer-primary ${
                (modal === "cancel" || modal === "return") && formStep === 2
                  ? "w-full gap-2"
                  : ""
              }`}
            >
              {(modal === "cancel" || modal === "return") && formStep === 2 ? (
                <button
                  type="button"
                  disabled={pending}
                  className="btn-outline min-h-11 px-6 text-[11px] uppercase tracking-[0.16em]"
                  onClick={() => setFormStep(1)}
                >
                  Back
                </button>
              ) : null}
              <button
                type="button"
                disabled={
                  pending ||
                  (modal === "return" &&
                    formStep === 1 &&
                    !Object.values(selectedItems).some((q) => q > 0)) ||
                  (modal === "cancel" && order.items.length < 1)
                }
                className="btn-modal-primary"
                onClick={() => {
                  if (modal === "cancel") {
                    if (formStep === 1) setFormStep(2);
                    else void submitCancel();
                    return;
                  }
                  if (modal === "return") {
                    if (formStep === 1) {
                      if (validateReturnForm()) setFormStep(2);
                    } else {
                      void submitReturn();
                    }
                    return;
                  }
                  void submitReview();
                }}
              >
                <BusyContent busy={pending} tone="light">
                  {modal === "cancel"
                    ? formStep === 1
                      ? "Continue"
                      : cancelRequiresSupport
                        ? "Submit request"
                        : "Confirm cancel"
                    : modal === "return"
                      ? formStep === 1
                        ? "Continue"
                        : "Submit return"
                      : pendingReviewProducts.filter((p) => p.productId !== productId)
                            .length > 0
                        ? "Save & next"
                        : "Submit review"}
                </BusyContent>
              </button>
            </div>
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
