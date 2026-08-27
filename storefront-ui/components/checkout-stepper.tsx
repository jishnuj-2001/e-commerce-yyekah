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
    <ol className="mx-auto mb-8 flex max-w-xl items-center justify-center gap-2 md:mb-10 md:gap-4">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li
            key={label}
            className="flex items-center gap-2 transition duration-300"
          >
            {n === 1 ? (
              <Link href="/cart" className="flex items-center gap-2">
                <StepDot n={n} done={done} active={active} />
                <span
                  className={`text-xs transition duration-300 ${
                    active ? "text-terracotta" : "text-muted"
                  }`}
                >
                  {label}
                </span>
              </Link>
            ) : (
              <>
                <StepDot n={n} done={done} active={active} />
                <span
                  className={`hidden text-xs transition duration-300 sm:inline ${
                    active ? "text-terracotta" : "text-muted"
                  }`}
                >
                  {label}
                </span>
              </>
            )}
            {n < 3 && (
              <span
                className={`mx-1 h-px w-6 transition-[background-color,width] duration-500 md:w-10 ${
                  done ? "bg-sage" : "bg-cream-dark"
                }`}
              />
            )}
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
    <div className="container-site py-6 md:py-10">
      <div className="confirm-reveal mx-auto max-w-lg">
        <CheckoutStepper current={step} />
        {children}
      </div>
    </div>
  );
}

function StepDot({ n, done, active }: { n: number; done: boolean; active: boolean }) {
  return (
    <span
      className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] transition duration-500 ${
        done
          ? "scale-100 bg-sage text-white"
          : active
            ? "scale-110 bg-terracotta text-white shadow-[0_0_0_4px_rgba(197,112,78,0.18)]"
            : "bg-cream-dark text-muted"
      }`}
    >
      {done ? "✓" : n}
    </span>
  );
}
