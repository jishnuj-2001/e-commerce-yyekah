"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, FieldLabel } from "@/components/ui-kit";

export type FailPackLine = {
  orderItemId: string;
  productName: string;
  size: string;
  quantity: number;
  imageUrl?: string | null;
};

export type FailPackReason = {
  subject: string;
  message: string;
  restock: { orderItemId: string; quantity: number }[];
};

export const FAIL_PACK_PRESETS: {
  id: string;
  label: string;
  subject: string;
  message: string;
}[] = [
  {
    id: "oos",
    label: "Out of stock",
    subject: "We’re sorry — item unavailable",
    message:
      "We’re truly sorry. Due to a stock issue on our side, we couldn’t fulfill this part of your order. We’ve opened a refund for these items and will process it as soon as possible. Thank you for your patience.",
  },
  {
    id: "damaged",
    label: "Damaged",
    subject: "We’re sorry — quality issue",
    message:
      "We’re sorry — we found a quality issue with an item before it could ship, so we stopped this pack rather than send something we’re not proud of. A refund has been opened and our team will complete it shortly. We apologize for the inconvenience.",
  },
  {
    id: "wrong-variant",
    label: "Wrong / missing size",
    subject: "We’re sorry — size unavailable",
    message:
      "We’re sorry. The size you ordered isn’t available from our warehouse right now, so we couldn’t ship this pack. A refund has been opened for these items. We apologize for letting you down on this order.",
  },
  {
    id: "not-serviceable",
    label: "Not serviceable",
    subject: "We’re sorry — couldn’t fulfill this pack",
    message:
      "We’re sorry — we weren’t able to fulfill or dispatch this part of your order from our side. A refund has been opened and will be processed soon. Thank you for understanding, and we apologize for the trouble.",
  },
  {
    id: "custom",
    label: "Custom",
    subject: "",
    message: "",
  },
];

type Props = {
  packLabel: string;
  itemName?: string;
  lines: FailPackLine[];
  /** During pick: stage only. After pick: immediate fail + refund. */
  mode?: "stage" | "commit";
  busy?: boolean;
  /** Legacy multi-pack orders: other packs keep going. */
  multiPack?: boolean;
  onCancel: () => void;
  onConfirm: (reason: FailPackReason) => void | Promise<void>;
};

const CLOSE_MS = 180;

export function FailPackReasonDialog({
  packLabel,
  itemName,
  lines,
  mode = "commit",
  multiPack = false,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [presetId, setPresetId] = useState(FAIL_PACK_PRESETS[0].id);
  const [subject, setSubject] = useState(FAIL_PACK_PRESETS[0].subject);
  const [message, setMessage] = useState(FAIL_PACK_PRESETS[0].message);
  const [restockQty, setRestockQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(lines.map((l) => [l.orderItemId, l.quantity])),
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
    const t = window.setTimeout(() => setEntered(true), 16);
    return () => window.clearTimeout(t);
  }, []);

  function requestClose() {
    if (busy || submitting || closing) return;
    setClosing(true);
    setEntered(false);
    window.setTimeout(() => onCancel(), CLOSE_MS);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, submitting, closing]);

  function selectPreset(id: string) {
    const preset = FAIL_PACK_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setSubject(preset.subject);
    setMessage(preset.message);
    setError(null);
  }

  function bumpRestock(orderItemId: string, delta: number, max: number) {
    setRestockQty((prev) => {
      const cur = prev[orderItemId] ?? max;
      return {
        ...prev,
        [orderItemId]: Math.min(max, Math.max(0, cur + delta)),
      };
    });
  }

  function goRestock() {
    const s = subject.trim();
    const m = message.trim();
    if (s.length < 3) {
      setError("Subject needs at least 3 characters");
      return;
    }
    if (m.length < 3) {
      setError("Message needs at least 3 characters");
      return;
    }
    setError(null);
    setStep(2);
  }

  async function submit() {
    if (submitting || busy || closing) return;
    setSubmitting(true);
    try {
      await onConfirm({
        subject: subject.trim(),
        message: message.trim(),
        restock: lines.map((l) => ({
          orderItemId: l.orderItemId,
          quantity: restockQty[l.orderItemId] ?? l.quantity,
        })),
      });
      setClosing(true);
      setEntered(false);
      window.setTimeout(() => onCancel(), CLOSE_MS);
    } catch {
      setSubmitting(false);
    }
  }

  if (!mounted) return null;

  const show = entered && !closing;
  const locked = busy || submitting || closing;

  return createPortal(
    <div
      className="fixed inset-0 z-[320] flex items-center justify-center p-4"
      role="presentation"
    >
      <button
        type="button"
        className={`absolute inset-0 bg-ink/35 backdrop-blur-md transition-opacity duration-200 ease-out ${
          show ? "opacity-100" : "opacity-0"
        }`}
        aria-label="Dismiss"
        disabled={locked}
        onClick={requestClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fail-pack-reason-title"
        className={`confirm-dialog glass-panel relative z-10 w-full max-w-lg overflow-hidden !rounded-[10px] transition duration-200 ease-out ${
          show
            ? "translate-y-0 scale-100 opacity-100"
            : "translate-y-2 scale-[0.98] opacity-0"
        }`}
      >
        <div className="border-b border-line/70 px-5 py-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
            {mode === "stage" ? "Stage can’t pick" : "Fail pack"} · step {step}{" "}
            of 2
          </p>
          <h2
            id="fail-pack-reason-title"
            className="mt-1.5 text-lg font-semibold tracking-tight text-ink"
          >
            {step === 1
              ? mode === "stage"
                ? `Stage ${packLabel}?`
                : `Fail ${packLabel}?`
              : `Restock · ${packLabel}`}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {step === 1
              ? mode === "stage"
                ? itemName
                  ? `${itemName} can’t be picked right now. ${packLabel} will be staged (no refund yet). You can still pick it if you find stock. Restock + refund run when you Complete pick.`
                  : `${packLabel} will be staged until Complete pick. You can undo or still pick lines.`
                : itemName
                  ? `${itemName} can’t be fulfilled. The whole ${packLabel} will be marked exception.${multiPack ? " Other packs continue." : ""}`
                  : `The whole ${packLabel} will be marked exception.${multiPack ? " Other packs continue." : ""}`
              : mode === "stage"
                ? "Draft restock qty for when this pack commits on Complete pick (default = remaining shippable)."
                : "Adjust units returning to on-hand (default = remaining shippable). Lower qty if shelf count is wrong or units are write-off / shrink."}
          </p>
        </div>

        {step === 1 ? (
          <div className="space-y-4 px-5 py-4">
            <div>
              <FieldLabel>Quick reason</FieldLabel>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FAIL_PACK_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={locked}
                    onClick={() => selectPreset(p.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      presetId === p.id
                        ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-ink"
                        : "border-line bg-white text-muted hover:border-ink/25 hover:text-ink"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <FieldLabel required>Subject</FieldLabel>
              <input
                className="field mt-1.5 w-full"
                value={subject}
                disabled={locked}
                maxLength={120}
                placeholder="Short reason title"
                onChange={(e) => {
                  setSubject(e.target.value);
                  setPresetId("custom");
                  setError(null);
                }}
              />
            </label>

            <label className="block">
              <FieldLabel required>Message</FieldLabel>
              <textarea
                className="field field-textarea mt-1.5 min-h-[5.5rem] w-full"
                value={message}
                disabled={locked}
                maxLength={500}
                placeholder="Customer-facing explanation (editable)"
                onChange={(e) => {
                  setMessage(e.target.value);
                  setPresetId("custom");
                  setError(null);
                }}
              />
            </label>

            {error ? (
              <p className="text-xs text-[var(--danger)]">{error}</p>
            ) : (
              <p className="text-[11px] text-muted">
                Subject and message go on the refund ticket and customer email.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 px-5 py-4">
            <ul className="space-y-2">
              {lines.map((l) => {
                const qty = restockQty[l.orderItemId] ?? l.quantity;
                const shrink = l.quantity - qty;
                return (
                  <li
                    key={l.orderItemId}
                    className="flex items-center justify-between gap-3 border border-line px-3 py-2.5"
                  >
                    <span className="min-w-0 text-sm">
                      <span className="font-medium">{l.productName}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {l.size} · ordered {l.quantity}
                        {shrink > 0 ? ` · shrink ${shrink}` : ""}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                        disabled={locked || qty <= 0}
                        onClick={() =>
                          bumpRestock(l.orderItemId, -1, l.quantity)
                        }
                        aria-label="Decrease restock"
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-sm font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                        disabled={locked || qty >= l.quantity}
                        onClick={() =>
                          bumpRestock(l.orderItemId, 1, l.quantity)
                        }
                        aria-label="Increase restock"
                      >
                        +
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-[11px] text-muted">
              {mode === "stage"
                ? "Saved on the pack now; refund ticket opens only when you Complete pick."
                : "Customer refund is for remaining shippable units on this pack (already short-picked lines stay refunded separately). Restock only changes warehouse on-hand."}
            </p>
          </div>
        )}

        <div className="panel-toolbar flex flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">
          <Button
            variant="ghost"
            size="sm"
            disabled={locked}
            onClick={() => (step === 2 ? setStep(1) : requestClose())}
          >
            {step === 2 ? "Back" : "Cancel"}
          </Button>
          {step === 1 ? (
            <Button size="sm" variant="primary" onClick={goRestock}>
              Next · restock
            </Button>
          ) : (
            <Button
              size="sm"
              variant={mode === "stage" ? "primary" : "danger"}
              loading={busy || submitting}
              onClick={() => void submit()}
            >
              {mode === "stage"
                ? "Stage can’t pick"
                : "Fail pack & open refund"}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function formatFailPackReason(reason: FailPackReason): string {
  return `${reason.subject.trim()} — ${reason.message.trim()}`;
}
