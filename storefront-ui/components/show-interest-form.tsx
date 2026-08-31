"use client";

import { useState } from "react";
import { toast } from "@/components/toast-host";
import { BusyContent } from "@/components/loader";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export default function ShowInterestForm({
  productId,
  size,
  collectionId,
}: {
  productId: string;
  size?: string;
  collectionId?: string;
}) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      toast("Enter a valid email", "error");
      return;
    }
    setPending(true);
    try {
      const res = await fetch(`${API_URL}/interest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          productId,
          size: size || undefined,
          collectionId: collectionId || undefined,
          note: "Interested in future collections / this piece",
        }),
      });
      if (!res.ok) throw new Error("failed");
      setDone(true);
      toast("Thanks — we'll note your interest", "success");
    } catch {
      toast("Could not save interest. Try again.", "error");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p className="mt-4 text-sm text-muted">
        Noted. We share updates when new collections open — not restocks of
        sold-out pieces.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="mt-4 border border-line bg-paper-muted/50 p-4"
    >
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
        Show interest
      </p>
      <p className="mt-1 text-sm text-ink/80">
        This size is unavailable. Tell us if you want something like it in a
        future collection — we do not restock sold-out drops.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@email.com"
          className="flex-1 border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-sage"
        />
        <button
          type="submit"
          disabled={pending}
          className="cta-link disabled:opacity-60"
        >
          <BusyContent busy={pending} tone="light">
            Notify me
          </BusyContent>
        </button>
      </div>
    </form>
  );
}
