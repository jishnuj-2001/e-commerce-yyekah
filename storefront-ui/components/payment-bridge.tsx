"use client";

import Image from "next/image";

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
    title: "Thank you",
    sub: "We've received your order and will begin preparing your delivery.",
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
    <div className="mx-auto w-full min-w-0 max-w-lg overflow-x-clip px-1 py-6 text-center sm:py-8">
      {/* Fixed-height icon slot — avoids layout jump when stage changes */}
      <div
        className="relative mx-auto flex h-16 w-[5.5rem] items-center justify-center"
        aria-hidden
      >
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ease-out ${
            pending ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <Image
            src="/brand/logo-ink.png"
            alt=""
            width={1400}
            height={678}
            unoptimized
            className="nav-logo-ink-loop h-10 w-auto object-contain"
          />
        </div>
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ease-out ${
            success ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <span className="flex h-16 w-16 items-center justify-center bg-ink text-2xl text-white">
            ✓
          </span>
        </div>
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ease-out ${
            failed ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <span className="flex h-16 w-16 items-center justify-center border border-ink/15 text-2xl text-ink/35">
            —
          </span>
        </div>
      </div>

      <p className="mt-8 text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
        {copy.eyebrow}
      </p>
      <h1
        className="mt-3 font-serif text-[2rem] leading-none tracking-tight text-ink sm:text-[2.35rem]"
        aria-live="polite"
      >
        {copy.title}
      </h1>
      <p className="mx-auto mt-4 max-w-sm text-[13px] leading-relaxed text-ink/50 sm:text-sm">
        {subOverride || copy.sub}
      </p>
      {orderId ? (
        <p className="mt-5 break-all text-[11px] uppercase tracking-[0.12em] text-ink/35">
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
  );
}
