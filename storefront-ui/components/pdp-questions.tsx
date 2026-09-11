"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "@/components/modal";
import { BusyContent } from "@/components/loader";
import { QaListSkeleton } from "@/components/skeletons";
import InlineEmailVerify from "@/components/inline-email-verify";
import { IconSearch } from "@/components/icons";
import {
  getProductQuestions,
  type ProductQuestion,
} from "@/lib/catalog";
import {
  submitProductQuestion,
  type MyProductQuestion,
} from "@/lib/customer-api";
import { hasVerifiedEmail } from "@/lib/contact";
import { useRequireAuth } from "@/lib/use-require-auth";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";
import {
  DisplayNameField,
  saveDisplayName,
} from "@/components/display-name-field";
import { usePhoneSheetViewport } from "@/lib/phone-sheet-viewport";

const PROMPTS = [
  "Does this run large or small?",
  "How does the fabric feel?",
  "Any special care for the dye or embroidery?",
  "How would you style this?",
];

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

function tokenize(query: string) {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 2);
}

function matchScore(item: ProductQuestion, query: string) {
  const hay = `${item.body} ${item.answer?.body ?? ""}`.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  if (hay.includes(q)) return 3;
  const tokens = tokenize(query);
  if (!tokens.length) return 0;
  const hits = tokens.filter((t) => hay.includes(t)).length;
  if (hits === tokens.length) return 2;
  if (hits > 0) return 1;
  return 0;
}

function mineStatusLabel(status: string) {
  if (status === "ANSWERED") return "You · YYEKAH replied";
  if (status === "REJECTED") return "You · not published";
  return "You · awaiting reply";
}

export default function PdpQuestions({
  productId,
  mineQuestions = [],
  open,
  onClose,
  onAsked,
}: {
  productId: string;
  mineQuestions?: MyProductQuestion[];
  open: boolean;
  onClose: () => void;
  onAsked?: () => void;
}) {
  const ready = useAuthStore((s) => s.ready);
  const user = useAuthStore((s) => s.user);
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const refresh = useAuthStore((s) => s.refresh);
  const requireAuth = useRequireAuth();
  const [items, setItems] = useState<ProductQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const sheet = usePhoneSheetViewport(open);

  useEffect(() => {
    if (!open) return;
    setSubmittedNote(null);
    setDisplayNameDraft(user?.name?.trim() || "");
    const t = window.setTimeout(() => inputRef.current?.focus(), 380);
    return () => window.clearTimeout(t);
  }, [open, user?.name]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void getProductQuestions(productId, { pageSize: 50 })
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
  }, [open, productId, user?.id]);

  async function submit(text: string) {
    const body = text.trim();
    if (body.length < 5) {
      toast("Question must be at least 5 characters", "error");
      return;
    }
    if (!hasVerifiedEmail(user)) return;
    if (!user?.name?.trim()) {
      const saved = await saveDisplayName(displayNameDraft);
      if (!saved) return;
    }
    setPending(true);
    try {
      const created = await submitProductQuestion(productId, body);
      setItems((prev) => [
        {
          id: created.id,
          displayName: created.displayName || "Customer",
          body: created.body,
          status: created.status,
          createdAt: created.createdAt,
          mine: true,
          answer: created.answer,
        },
        ...prev,
      ]);
      setQuery("");
      const addr = user?.email || "you";
      setSubmittedNote(
        `We’ll email ${addr} when YYEKAH replies.`,
      );
      toast("Question submitted", "success");
      onAsked?.();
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
  const mine = (mineQuestions.length
    ? mineQuestions
    : items.filter((q) => q.mine)
  ).slice().sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    return tb - ta;
  });
  const mineIds = new Set(mine.map((q) => q.id));
  const published = items.filter(
    (q) => q.status === "ANSWERED" && q.answer?.body && !mineIds.has(q.id),
  );
  const trimmed = query.trim();
  const searching = trimmed.length >= 2;
  const matches = useMemo(() => {
    if (!searching) return [];
    return published
      .map((q) => ({ q, score: matchScore(q, trimmed) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.q);
  }, [published, searching, trimmed]);
  const strongMatch = searching && matches.some((q) => matchScore(q, trimmed) >= 2);
  const canPostUnanswered = trimmed.length >= 5 && !strongMatch;

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="pdp-questions-title"
      panelClassName="flex max-sm:h-[min(88dvh,100%)] max-sm:min-h-[min(88dvh,100%)] w-full flex-col overflow-hidden !p-0 sm:h-full sm:!max-w-md"
      panelStyle={sheet.panelStyle}
      rootStyle={sheet.rootStyle}
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-ink/10 px-5 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                Product
              </p>
              <h2
                id="pdp-questions-title"
                className="mt-1 font-serif text-2xl tracking-tight text-ink"
              >
                {mine.length > 1
                  ? "Your questions"
                  : mine.length === 1
                    ? "Your question"
                    : "Questions"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 px-1 py-1 text-[11px] uppercase tracking-[0.14em] text-muted transition hover:text-ink"
            >
              Close
            </button>
          </div>

          <label className="relative mt-4 block">
            <span className="sr-only">Search answers</span>
            <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-ink/35">
              <IconSearch />
            </span>
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSubmittedNote(null);
              }}
              placeholder="Search fit, fabric, care…"
              className="h-11 w-full border-b border-ink/15 bg-transparent pl-8 pr-2 text-sm text-ink outline-none placeholder:text-ink/35 transition-[border-color] duration-300 ease-[cubic-bezier(0.2,0,0,1)] focus:border-ink"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {loading ? (
            <QaListSkeleton />
          ) : (
            <div className="skeleton-swap-in">
              {mine.length > 0 ? (
                <div className="mb-6">
                  <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                    {mine.length === 1 ? "Yours" : `${mine.length} from you`}
                  </p>
                  <ul className="space-y-4">
                  {mine.map((q) => (
                    <li key={q.id} className="qa-thread border-b border-ink/10 pb-4">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-ink/40">
                        {mineStatusLabel(q.status)}
                        {q.createdAt ? (
                          <span className="ml-2 normal-case tracking-normal text-ink/30">
                            · {formatDate(q.createdAt)}
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink">{q.body}</p>
                      {q.status === "ANSWERED" && q.answer?.body ? (
                        <div className="mt-3 border-l border-ink/15 pl-4">
                          <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                            YYEKAH
                          </p>
                          <p className="mt-1.5 text-sm leading-relaxed text-ink/70">
                            {q.answer.body}
                          </p>
                        </div>
                      ) : null}
                      {q.status === "REJECTED" ? (
                        <p className="mt-2 text-sm leading-relaxed text-ink/50">
                          We could not publish this question.
                        </p>
                      ) : null}
                    </li>
                  ))}
                  </ul>
                </div>
              ) : null}

              {searching && matches.length > 0 ? (
                <ul className="space-y-5">
                  {matches.map((q) => (
                    <li key={q.id} className="qa-thread border-b border-ink/10 pb-5">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-ink/40">
                        {q.displayName?.trim() || "Customer"}
                        {q.createdAt ? (
                          <span className="ml-2 normal-case tracking-normal text-ink/30">
                            · {formatDate(q.createdAt)}
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-2 text-[15px] leading-relaxed text-ink">{q.body}</p>
                      <div className="mt-3 border-l border-ink/15 pl-4">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                          YYEKAH
                        </p>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink/70">
                          {q.answer?.body}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : searching ? (
                <p className="qa-copy text-sm leading-relaxed text-ink/55">
                  No published answer matches “{trimmed}”.
                </p>
              ) : (
                <div className="qa-copy">
                  <p className="text-sm leading-relaxed text-ink/55">
                    Search published answers. If nothing matches, you can post a
                    question.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="qa-chip border border-ink/15 px-2.5 py-1 text-[11px] text-ink/60 transition hover:border-ink/35 hover:text-ink"
                        onClick={() => {
                          setQuery(prompt);
                          setSubmittedNote(null);
                          inputRef.current?.focus();
                        }}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className={`qa-ask-slot ${canPostUnanswered ? "is-open" : ""}`}>
                <div>
                  <div className="mt-8 border-t border-ink/10 pt-6">
                    <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/40">
                      Ask this question
                    </p>
                    {submittedNote ? (
                      <p className="mt-3 text-sm leading-relaxed text-ink/65">
                        {submittedNote}
                      </p>
                    ) : !ready ? (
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
                          void submit(trimmed);
                        }}
                      >
                        {!user?.name?.trim() ? (
                          <DisplayNameField
                            value={displayNameDraft}
                            onChange={setDisplayNameDraft}
                          />
                        ) : null}
                        <p className="text-sm leading-relaxed text-ink">{trimmed}</p>
                        <button
                          type="submit"
                          disabled={pending}
                          className="cta-link disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <BusyContent busy={pending} tone="dark" variant="underline">
                            Submit question
                          </BusyContent>
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
