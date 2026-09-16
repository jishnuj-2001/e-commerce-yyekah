"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";

/** Pre-pay is one Bag step (items + address + coupons), then payment, then done. */
const STEPS = ["Bag", "Payment", "Done"] as const;

function scrollTrainToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
}

export default function CheckoutStepper({
  current,
  scrollOnMount = true,
}: {
  current: 1 | 2 | 3;
  /** Bag checkout is already at the right place; Razorpay must not yank it. */
  scrollOnMount?: boolean;
}) {
  useEffect(() => {
    if (!scrollOnMount) return;
    scrollTrainToTop();
  }, [current, scrollOnMount]);

  return (
    <nav
      aria-label="Checkout progress"
      className="mb-8 flex max-w-full justify-center overflow-x-clip px-1 sm:mb-10"
    >
      <ol className="inline-flex max-w-full shrink items-center">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const done = n < current;
          const active = n === current;
          return (
            <li key={label} className="flex items-center">
              {n === 1 ? (
                <Link
                  href="/cart"
                  aria-label={label}
                  className="flex items-center gap-1.5 sm:gap-2"
                >
                  <StepMark n={n} done={done} active={active} />
                  <span
                    className={`hidden text-[10px] font-medium uppercase tracking-[0.16em] sm:inline ${
                      active
                        ? "text-[color:var(--madder)]"
                        : done
                          ? "text-ink"
                          : "text-ink/35"
                    }`}
                  >
                    {label}
                  </span>
                </Link>
              ) : (
                <div
                  className="flex items-center gap-1.5 sm:gap-2"
                  aria-label={label}
                >
                  <StepMark n={n} done={done} active={active} />
                  <span
                    className={`hidden text-[10px] font-medium uppercase tracking-[0.16em] sm:inline ${
                      active
                        ? "text-[color:var(--madder)]"
                        : done
                          ? "text-ink"
                          : "text-ink/35"
                    }`}
                  >
                    {label}
                  </span>
                </div>
              )}
              {i < STEPS.length - 1 ? (
                <span
                  className={`mx-2 h-px w-6 shrink-0 sm:mx-4 sm:w-14 ${
                    n < current ? "bg-[color:var(--sage)]" : "bg-ink/12"
                  }`}
                  aria-hidden
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Shared shell so payment handoff, processing, and confirmation share one layout. */
export function PostPaymentShell({
  step,
  children,
  wide = false,
}: {
  step: 2 | 3;
  children: ReactNode;
  /** Paid confirmation matches order-details column width. */
  wide?: boolean;
}) {
  useEffect(() => {
    scrollTrainToTop();
  }, [step]);

  return (
    <div className="container-site page-enter overflow-x-clip py-8 md:py-12">
      <div
        className={`mx-auto min-w-0 overflow-x-clip ${wide ? "max-w-2xl" : "max-w-lg"}`}
      >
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
      className={`flex h-5 w-5 shrink-0 items-center justify-center text-[9px] tabular-nums ${
        done
          ? "bg-[color:var(--sage)] text-white"
          : active
            ? "bg-[color:var(--madder)] text-white sf-pipeline-current"
            : "text-ink/30"
      }`}
      aria-current={active ? "step" : undefined}
    >
      {done ? "✓" : n}
    </span>
  );
}
