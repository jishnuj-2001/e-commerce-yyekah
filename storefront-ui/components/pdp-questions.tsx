"use client";

import { useEffect, useRef, useState } from "react";
import { BusyContent } from "@/components/loader";
import InlineEmailVerify from "@/components/inline-email-verify";
import {
  getProductQuestions,
  type ProductQuestion,
} from "@/lib/catalog";
import { submitProductQuestion } from "@/lib/customer-api";
import { hasVerifiedEmail } from "@/lib/contact";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export default function PdpQuestions({ productId }: { productId: string }) {
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const refresh = useAuthStore((s) => s.refresh);
  const requireAuth = useRequireAuth();
  const [items, setItems] = useState<ProductQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    setInView(false);
    setItems([]);
    setLoading(true);
    const el = sectionRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: "240px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [productId]);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    setLoading(true);
    void getProductQuestions(productId, { pageSize: 30 })
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data?.items) ? data.items : []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inView, productId]);

  async function submit() {
    const text = body.trim();
    if (text.length < 5) {
      toast("Question must be at least 5 characters", "error");
      return;
    }
    if (!hasVerifiedEmail(user)) return;
    setPending(true);
    try {
      const created = await submitProductQuestion(productId, text);
      setItems((prev) => [
        {
          id: created.id,
          displayName: created.displayName || "Customer",
          body: created.body,
          status: created.status,
          createdAt: created.createdAt,
          answer: created.answer,
        },
        ...prev,
      ]);
      setBody("");
      toast("Question submitted", "success");
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Could not submit question",
        "error",
      );
    } finally {
      setPending(false);
    }
  }

  const loggedIn = ready && isLoggedIn() && user;
  const canAsk = loggedIn && hasVerifiedEmail(user);

  return (
    <section ref={sectionRef}>
      <div>
        <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/45">
          Product
        </p>
        <h2 className="mt-1.5 font-serif text-[1.75rem] leading-none text-ink md:text-[2.15rem]">
          Questions
        </h2>
      </div>

      <div className="mt-8 space-y-8">
        {loading ? (
          <p className="text-sm text-ink/45">Loading questions…</p>
        ) : items.length === 0 ? (
          <p className="max-w-md text-[15px] leading-relaxed text-ink/65">
            No questions yet. Ask about fit, fabric, or how this piece wears.
          </p>
        ) : (
          <ul className="space-y-6 border-t border-ink/10">
            {items.map((q) => (
              <li
                key={q.id}
                className="border-b border-ink/10 py-5"
              >
                <p className="text-[11px] uppercase tracking-[0.14em] text-ink/40">
                  {q.displayName?.trim() || "Customer"}
                  {q.createdAt ? (
                    <span className="ml-2 normal-case tracking-normal text-ink/30">
                      · {formatDate(q.createdAt)}
                    </span>
                  ) : null}
                </p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink">
                  {q.body}
                </p>
                {q.answer?.body ? (
                  <div className="mt-3 border-l border-ink/15 pl-4">
                    <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                      YYEKAH
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink/70">
                      {q.answer.body}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-[12px] text-ink/40">Awaiting reply</p>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="max-w-xl">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/40">
            Ask a question
          </p>
          {!ready ? (
            <p className="mt-3 text-sm text-ink/45">Checking session…</p>
          ) : !loggedIn ? (
            <div className="mt-3">
              <p className="text-sm text-ink/55">
                Sign in to ask about this piece.
              </p>
              <button
                type="button"
                className="cta-link mt-4"
                onClick={() => requireAuth()}
              >
                Sign in to ask
              </button>
            </div>
          ) : !canAsk ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm text-ink/55">
                Verify your email before asking a product question.
              </p>
              <InlineEmailVerify
                initialEmail={user?.email}
                hint="Verify your email before asking a product question."
                onVerified={() => {
                  void refresh();
                }}
              />
            </div>
          ) : (
            <form
              className="mt-3 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Ask about fit, fabric, length…"
                className="w-full resize-y border border-ink/15 bg-transparent px-3 py-2.5 text-sm text-ink placeholder:text-ink/35 focus:border-ink/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={pending || body.trim().length < 5}
                className="cta-link disabled:cursor-not-allowed disabled:opacity-35"
              >
                <BusyContent busy={pending} tone="dark">
                  Submit question
                </BusyContent>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
