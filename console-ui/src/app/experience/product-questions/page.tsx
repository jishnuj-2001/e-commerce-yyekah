"use client";

import { useCallback, useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  SegmentedControl,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import {
  consoleApi,
  type ProductQuestionAdmin,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const STATUS_TABS = [
  { value: "OPEN", label: "Open" },
  { value: "ANSWERED", label: "Answered" },
  { value: "REJECTED", label: "Rejected" },
] as const;

type StatusTab = (typeof STATUS_TABS)[number]["value"];

function statusTone(status: string) {
  if (status === "ANSWERED") return "olive" as const;
  if (status === "REJECTED") return "terracotta" as const;
  return "neutral" as const;
}

export default function ProductQuestionsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState<StatusTab>("OPEN");
  const [items, setItems] = useState<ProductQuestionAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await consoleApi.listProductQuestions({ status });
      setItems(res.items);
      setSelectedId((prev) =>
        prev && res.items.some((i) => i.id === prev)
          ? prev
          : res.items[0]?.id ?? null,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [status, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setReply(selected?.answer?.body ?? "");
  }, [selected?.id, selected?.answer?.body]);

  async function submitAnswer() {
    if (!selected) return;
    if (!reply.trim()) {
      toast.error("Write an answer first");
      return;
    }
    setBusy(true);
    try {
      await consoleApi.answerProductQuestion(selected.id, {
        body: reply.trim(),
      });
      toast.success("Answer published");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rejectQuestion() {
    if (!selected) return;
    const ok = await confirm({
      title: "Reject this question?",
      description: "It will leave the public storefront and stay in Rejected.",
      confirmLabel: "Reject",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await consoleApi.rejectProductQuestion(selected.id);
      toast.success("Question rejected");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        eyebrow="Experience"
        title="Product Q&A"
        description="Answer customer questions on product pages. Email stays staff-only."
      />

      <div className="mb-4">
        <SegmentedControl
          options={STATUS_TABS.map((t) => ({
            value: t.value,
            label: t.label,
          }))}
          value={status}
          onChange={(v) => setStatus(v as StatusTab)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel>
          {loading ? (
            <TableSkeleton rows={6} />
          ) : items.length === 0 ? (
            <EmptyState
              title={`No ${status.toLowerCase()} questions`}
              description="Customer product questions will show up here."
            />
          ) : (
            <ul className="divide-y divide-line">
              {items.map((row) => {
                const active = row.id === selectedId;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(row.id)}
                      className={`w-full px-1 py-3 text-left transition ${
                        active ? "bg-paper-muted/60" : "hover:bg-paper-muted/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-ink">
                          {row.product.name}
                        </p>
                        <SoftBadge tone={statusTone(row.status)}>
                          {row.status}
                        </SoftBadge>
                        <span className="text-xs text-muted">
                          {formatDate(row.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-ink/70">
                        {row.displayName || "Customer"}: {row.body}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel>
          {!selected ? (
            <EmptyState
              title="Select a question"
              description="Pick one from the list to reply or reject."
            />
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Product
                </p>
                <p className="mt-1 font-medium text-ink">
                  {selected.product.name}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  From
                </p>
                <p className="mt-1 text-sm text-ink">
                  {selected.displayName || "Customer"} · {selected.email}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
                  Question
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {selected.body}
                </p>
              </div>

              {selected.status !== "REJECTED" ? (
                <div>
                  <FieldLabel>Answer</FieldLabel>
                  <textarea
                    id="qa-reply"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    rows={6}
                    className="mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-ink"
                    placeholder="Write a clear answer for the storefront…"
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void submitAnswer()}
                    >
                      {selected.answer ? "Update answer" : "Publish answer"}
                    </Button>
                    {selected.status === "OPEN" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void rejectQuestion()}
                      >
                        Reject
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  This question was rejected and is hidden from the storefront.
                </p>
              )}
            </div>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}
