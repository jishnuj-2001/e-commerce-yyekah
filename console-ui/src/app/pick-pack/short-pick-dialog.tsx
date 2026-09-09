"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, FieldLabel } from "@/components/ui-kit";

export type ShortPickLine = {
  orderItemId: string;
  productName: string;
  size: string;
  quantity: number;
  failedQty?: number;
  imageUrl?: string | null;
};

export type ShortPickReason = {
  subject: string;
  message: string;
  quantity: number;
  restockQty: number;
};

const PRESETS: { id: string; label: string; subject: string; message: string }[] =
  [
    {
      id: "oos",
      label: "Out of stock",
      subject: "We’re sorry — item unavailable",
      message:
        "We’re truly sorry. This item wasn’t available when we packed your order. We’ve opened a refund for it. The rest of your order still ships.",
    },
    {
      id: "damaged",
      label: "Damaged",
      subject: "We’re sorry — quality issue",
      message:
        "We’re sorry — we found a quality issue with this item before it could ship, so we held it back. A refund has been opened for that item. Everything else in your order still ships.",
    },
    {
      id: "wrong-variant",
      label: "Wrong / missing size",
      subject: "We’re sorry — size unavailable",
      message:
        "We’re sorry. The size you ordered isn’t available from our warehouse right now. We’ve opened a refund for that item. The rest of your order still ships.",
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
  line: ShortPickLine;
  /** Remaining shippable on this line. */
  maxQty: number;
  /** Suggested drop qty (usually unpicked remainder). */
  defaultQty: number;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: ShortPickReason) => void | Promise<void>;
};

const CLOSE_MS = 180;

export function ShortPickDialog({
  packLabel,
  line,
  maxQty,
  defaultQty,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [subject, setSubject] = useState(PRESETS[0].subject);
  const [message, setMessage] = useState(PRESETS[0].message);
  const [quantity, setQuantity] = useState(
    Math.min(maxQty, Math.max(1, defaultQty)),
  );
  const [restockQty, setRestockQty] = useState(
    Math.min(maxQty, Math.max(1, defaultQty)),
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
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function selectPreset(id: string) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(id);
    if (id !== "custom") {
      setSubject(p.subject);
      setMessage(p.message);
    }
    setError(null);
  }

  function bumpQty(delta: number) {
    setQuantity((q) => {
      const next = Math.min(maxQty, Math.max(1, q + delta));
      setRestockQty((r) => Math.min(next, r));
      return next;
    });
  }

  async function submit() {
    if (submitting || busy || closing) return;
    if (subject.trim().length < 3 || message.trim().length < 3) {
      setError("Subject and message must be at least 3 characters");
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm({
        subject: subject.trim(),
        message: message.trim(),
        quantity,
        restockQty: Math.min(quantity, Math.max(0, restockQty)),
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
  const remainingAfter = maxQty - quantity;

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
        aria-label="Close"
        onClick={requestClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="short-pick-title"
        className={`relative w-full max-w-md overflow-hidden rounded-2xl border border-line bg-white shadow-xl transition duration-200 ease-out ${
          show ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <div className="border-b border-line px-5 py-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
            Short pick · {packLabel}
          </p>
          <h2
            id="short-pick-title"
            className="mt-1.5 text-lg font-semibold tracking-tight text-ink"
          >
            Drop {line.productName}?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {line.size} · {maxQty} still on this pack. Refund those units only.
            {remainingAfter > 0
              ? " The rest stays on this pack and ships on the same AWB."
              : " This is the last remaining stock on the pack — it will be marked failed."}
          </p>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div>
            <FieldLabel>Quick reason</FieldLabel>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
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

          <div className="flex items-center justify-between gap-3 border border-line px-3 py-2.5">
            <span className="text-sm">
              <span className="font-medium">Drop qty</span>
              <span className="mt-0.5 block text-[11px] text-muted">
                Restock {restockQty}/{quantity}
                {quantity - restockQty > 0
                  ? ` · shrink ${quantity - restockQty}`
                  : ""}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                disabled={locked || quantity <= 1}
                onClick={() => bumpQty(-1)}
                aria-label="Decrease drop qty"
              >
                −
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                disabled={locked || quantity >= maxQty}
                onClick={() => bumpQty(1)}
                aria-label="Increase drop qty"
              >
                +
              </button>
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 border border-line px-3 py-2.5">
            <span className="text-sm">
              <span className="font-medium">Restock</span>
              <span className="mt-0.5 block text-[11px] text-muted">
                Put back on hand (0 = shrink)
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                disabled={locked || restockQty <= 0}
                onClick={() => setRestockQty((r) => Math.max(0, r - 1))}
                aria-label="Decrease restock"
              >
                −
              </button>
              <span className="w-8 text-center text-sm font-semibold tabular-nums">
                {restockQty}
              </span>
              <button
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-sm font-medium hover:bg-[var(--paper-deep)] disabled:opacity-40"
                disabled={locked || restockQty >= quantity}
                onClick={() =>
                  setRestockQty((r) => Math.min(quantity, r + 1))
                }
                aria-label="Increase restock"
              >
                +
              </button>
            </span>
          </div>

          {error ? (
            <p className="text-xs text-[var(--danger)]">{error}</p>
          ) : (
            <p className="text-[11px] text-muted">
              Use Fail this pack only when nothing in the box should leave the
              warehouse.
            </p>
          )}
        </div>

        <div className="panel-toolbar flex flex-wrap justify-end gap-2 border-t border-line/70 px-5 py-3.5">
          <Button
            variant="ghost"
            size="sm"
            disabled={locked}
            onClick={requestClose}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            loading={locked}
            onClick={() => void submit()}
          >
            Short pick & refund
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
