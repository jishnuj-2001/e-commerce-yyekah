"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import InlineEmailVerify from "@/components/inline-email-verify";
import { BusyContent } from "@/components/loader";
import { Skeleton } from "@/components/skeletons";
import {
  fetchMyProductInterests,
  submitProductInterest,
} from "@/lib/customer-api";
import { hasVerifiedEmail, profileAddEmailHref } from "@/lib/contact";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";

function interestMatchesSize(
  rowSize: string | null | undefined,
  selected?: string,
) {
  if (!selected) return true;
  return rowSize?.trim().toLowerCase() === selected.trim().toLowerCase();
}

export default function ShowInterestForm({
  productId,
  size,
  sizeLabel,
  variantId,
  collectionId,
  embedded = false,
}: {
  productId: string;
  size?: string;
  sizeLabel?: string;
  variantId?: string;
  collectionId?: string;
  /** Renders inside the shared PDP action panel (no outer card). */
  embedded?: boolean;
}) {
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const refresh = useAuthStore((s) => s.refresh);
  const requireAuth = useRequireAuth();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [alreadyNoted, setAlreadyNoted] = useState(false);
  const [checking, setChecking] = useState(true);

  const copy =
    sizeLabel || size
      ? `Size ${sizeLabel || size} is unavailable. Tell us if you want something like it in a future collection — we do not restock sold-out drops.`
      : "This piece is sold through. Tell us if you want something like it in a future collection — we do not restock sold-out drops.";

  useEffect(() => {
    if (!ready) return;
    if (!isLoggedIn() || !hasVerifiedEmail(user)) {
      setChecking(false);
      setAlreadyNoted(false);
      setDone(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    setDone(false);
    setAlreadyNoted(false);
    void fetchMyProductInterests(productId)
      .then((rows) => {
        if (cancelled) return;
        const noted = rows.some((row) => interestMatchesSize(row.size, size));
        setAlreadyNoted(noted);
        if (noted) setDone(true);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, user?.id, user?.emailVerified, productId, size, isLoggedIn]);

  async function submit() {
    if (!hasVerifiedEmail(user)) return;
    setPending(true);
    try {
      const result = await submitProductInterest({
        productId,
        variantId: variantId || undefined,
        size: size || undefined,
        collectionId: collectionId || undefined,
        note: "Interested in future collections / this piece",
      });
      setDone(true);
      setAlreadyNoted(Boolean(result.alreadySubmitted));
      toast(
        result.alreadySubmitted
          ? "Interest already noted for this size"
          : "Thanks — we'll note your interest",
        "success",
      );
    } catch (e) {
      toast((e as Error).message || "Could not save interest. Try again.", "error");
    } finally {
      setPending(false);
    }
  }

  const shellClass = embedded ? "" : "pdp-interest-card";

  function wrap(content: React.ReactNode) {
    if (embedded) return content;
    return <div className={shellClass}>{content}</div>;
  }

  if (done) {
    return wrap(
      <>
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Interest noted
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink/65">
          {alreadyNoted
            ? `We already have your interest for ${
                sizeLabel || size ? `size ${sizeLabel || size}` : "this piece"
              } on `
            : "Noted for "}
          <span className="font-medium text-ink">{user?.email}</span>
          {alreadyNoted
            ? ". No need to submit again — we'll share updates when new collections open."
            : ". We share updates when new collections open — not restocks of sold-out pieces."}
        </p>
      </>,
    );
  }

  if (!ready || checking) {
    return wrap(
      <div className="space-y-2" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-4 w-full max-w-sm" />
        <Skeleton className="h-4 w-[80%] max-w-xs" />
      </div>,
    );
  }

  if (!isLoggedIn()) {
    return wrap(
      <>
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Show interest
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink/65">{copy}</p>
        <button
          type="button"
          className="cta-link cta-link-block mt-5"
          onClick={() => requireAuth()}
        >
          Sign in to show interest
        </button>
      </>,
    );
  }

  if (!hasVerifiedEmail(user)) {
    return wrap(
      <>
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
          Show interest
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink/65">{copy}</p>
        <p className="mt-4 text-[12px] text-ink/55">
          Verify your email to register interest — we only accept requests from
          signed-in accounts with a confirmed address.
        </p>
        <InlineEmailVerify
          initialEmail={user?.email}
          hint=""
          onVerified={() => void refresh()}
        />
        <Link
          href={profileAddEmailHref()}
          className="mt-3 inline-block text-[11px] tracking-wide text-ink/45 underline decoration-ink/20 underline-offset-4 hover:text-ink"
        >
          Open account profile
        </Link>
      </>,
    );
  }

  return wrap(
    <>
      <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-ink/40">
        Show interest
      </p>
      <p className="mt-3 text-sm leading-relaxed text-ink/65">{copy}</p>
      <p className="mt-4 text-[12px] text-ink/50">
        Using{" "}
        <span className="font-medium text-ink/70">{user?.email}</span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => void submit()}
        className="cta-link cta-link-block mt-5 disabled:opacity-50"
      >
        <BusyContent busy={pending} tone="dark">
          Show interest
        </BusyContent>
      </button>
    </>,
  );
}
