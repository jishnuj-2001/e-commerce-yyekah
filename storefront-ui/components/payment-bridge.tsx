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
    eyebrow: "Payment received",
    title: "Confirming your order",
    sub: "We're verifying with our payment partner. Please keep this tab open.",
  },
  confirmed: {
    eyebrow: "Payment received",
    title: "Payment confirmed",
    sub: "Your payment went through. We're placing your order now.",
  },
  placed: {
    eyebrow: "Payment successful",
    title: "Order confirmed",
    sub: "Thank you — we've received your order and will begin preparing your delivery.",
  },
  failed: {
    eyebrow: "Payment incomplete",
    title: "Payment not completed",
    sub: "This order was cancelled or payment failed. Check your bag and try again.",
  },
  timeout: {
    eyebrow: "Still processing",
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

  return (
    <div className="pay-bridge mx-auto w-full max-w-lg border border-line bg-white px-6 py-10 text-center md:px-10">
      <div key={stage} className="pay-bridge-stage">
        <div className="relative mx-auto h-20 w-20">
          {stage === "pending" && (
            <>
              <span
                aria-hidden
                className="pay-bridge-pulse absolute inset-0 rounded-full bg-terracotta/15"
              />
              <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-line bg-cream">
                <Spinner className="h-8 w-8" tone="dark" />
              </div>
            </>
          )}
          {success && (
            <>
              <span
                aria-hidden
                className="animate-success-ring absolute inset-0 rounded-full bg-sage/35"
              />
              <div className="animate-success-pop relative flex h-20 w-20 items-center justify-center rounded-full bg-sage text-3xl text-white shadow-[0_8px_28px_rgba(107,142,110,0.35)]">
                ✓
              </div>
            </>
          )}
          {failed && (
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-line bg-cream text-2xl text-muted">
              …
            </div>
          )}
        </div>

        <p
          className={`mt-6 text-[11px] font-medium uppercase tracking-[0.18em] ${
            success
              ? "text-sage"
              : stage === "pending"
                ? "text-terracotta"
                : "text-muted"
          }`}
        >
          {copy.eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl md:text-4xl">{copy.title}</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted">
          {subOverride || copy.sub}
        </p>
        {orderId && stage !== "failed" ? (
          <p className="mt-4 font-mono text-sm text-terracotta">#{orderId}</p>
        ) : null}
      </div>

      {failed && (onRetry || onAccount) ? (
        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
          {onRetry && (
            <button type="button" className="btn-primary" onClick={onRetry}>
              Check again
            </button>
          )}
          {onAccount && (
            <button type="button" className="btn-outline" onClick={onAccount}>
              View orders
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
