"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";

/** Pre-pay is one Bag step (items + address + coupons), then payment, then done. */
const STEPS = ["Bag", "Payment", "Done"] as const;

function scrollTrainToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
}

export default function CheckoutStepper({ current }: { current: 1 | 2 | 3 }) {
  useEffect(() => {
    scrollTrainToTop();
  }, [current]);

  return (
    <ol className="mb-8 flex max-w-sm items-center gap-0 sm:mb-10">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex flex-1 items-center min-w-0">
            {n === 1 ? (
              <Link href="/cart" className="flex min-w-0 items-center gap-2">
                <StepMark n={n} done={done} active={active} />
                <span
                  className={`truncate text-[10px] font-medium uppercase tracking-[0.16em] ${
                    active ? "text-ink" : "text-ink/35"
                  }`}
                >
                  {label}
                </span>
              </Link>
            ) : (
              <div className="flex min-w-0 items-center gap-2">
                <StepMark n={n} done={done} active={active} />
                <span
                  className={`truncate text-[10px] font-medium uppercase tracking-[0.16em] ${
                    active ? "text-ink" : "text-ink/35"
                  }`}
                >
                  {label}
                </span>
              </div>
            )}
            {n < 3 ? (
              <span
                className={`mx-2 h-px flex-1 min-w-[0.5rem] sm:mx-3 ${
                  done ? "bg-ink" : "bg-ink/12"
                }`}
                aria-hidden
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Shared shell so payment handoff, processing, and confirmation share one layout. */
export function PostPaymentShell({
  step,
  children,
}: {
  step: 2 | 3;
  children: ReactNode;
}) {
  useEffect(() => {
    scrollTrainToTop();
  }, [step]);

  return (
    <div className="container-site page-enter py-8 md:py-12">
      <div className="confirm-reveal mx-auto max-w-lg">
        <CheckoutStepper current={step} />
        {children}
      </div>
    </div>
  );
}

function StepMark({
  n,
  done,
  active,
}: {
  n: number;
  done: boolean;
  active: boolean;
}) {
  return (
    <span
      className={`flex h-5 w-5 items-center justify-center text-[9px] tabular-nums ${
        done || active ? "bg-ink text-white" : "text-ink/30"
      }`}
      aria-current={active ? "step" : undefined}
    >
      {done ? "✓" : n}
    </span>
  );
}
