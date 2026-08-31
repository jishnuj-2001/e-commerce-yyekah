"use client";

import { Spinner } from "@/components/loader";

export type PaymentBridgeStage =
  | "pending"
  | "confirmed"
  | "placed"
  | "failed"
  | "timeout";

const COPY: Record<
  PaymentBridgeStage,
  { eyebrow: string; title: string; sub: string }
> = {
  pending: {
    eyebrow: "Payment",
    title: "Confirming your order",
    sub: "We're verifying with our payment partner. Please keep this tab open.",
  },
  confirmed: {
    eyebrow: "Payment",
    title: "Payment confirmed",
    sub: "Your payment went through. We're placing your order now.",
  },
  placed: {
    eyebrow: "Order",
    title: "Order confirmed",
    sub: "Thank you — we've received your order and will begin preparing your delivery.",
  },
  failed: {
    eyebrow: "Payment",
    title: "Payment not completed",
    sub: "This order was cancelled or payment failed. Check your bag and try again.",
  },
  timeout: {
    eyebrow: "Payment",
    title: "Taking longer than usual",
    sub: "Payment may have gone through — check Order history, or try again.",
  },
};

export default function PaymentBridge({
  stage,
  orderId,
  subOverride,
  onRetry,
  onAccount,
}: {
  stage: PaymentBridgeStage;
  orderId?: string;
  subOverride?: string;
  onRetry?: () => void;
  onAccount?: () => void;
}) {
  const copy = COPY[stage];
  const failed = stage === "failed" || stage === "timeout";
  const success = stage === "confirmed" || stage === "placed";
  const pending = stage === "pending";

  return (
    <div className="mx-auto w-full max-w-lg border border-ink/10 bg-white px-6 py-12 text-center md:px-10 md:py-14">
      <div key={stage} className="confirm-reveal">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
          {pending ? (
            <Spinner className="h-9 w-9" tone="dark" />
          ) : null}
          {success ? (
            <span
              className="flex h-16 w-16 items-center justify-center border border-ink bg-ink text-2xl text-white"
              aria-hidden
            >
              ✓
            </span>
          ) : null}
          {failed ? (
            <span
              className="flex h-16 w-16 items-center justify-center border border-ink/20 text-2xl text-ink/40"
              aria-hidden
            >
              —
            </span>
          ) : null}
        </div>

        <p className="mt-8 text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          {copy.eyebrow}
        </p>
        <h1 className="mt-3 font-serif text-3xl tracking-tight text-ink md:text-4xl">
          {copy.title}
        </h1>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-ink/55">
          {subOverride || copy.sub}
        </p>
        {orderId ? (
          <p className="mt-5 font-mono text-[11px] tracking-wide text-ink/40">
            {orderId}
          </p>
        ) : null}

        {(onRetry || onAccount) && failed ? (
          <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-center">
            {onRetry ? (
              <button type="button" className="cta-link" onClick={onRetry}>
                Try again
              </button>
            ) : null}
            {onAccount ? (
              <button type="button" className="cta-link-muted" onClick={onAccount}>
                Your orders
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
