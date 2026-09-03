"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/require-role";
import {
  Button,
  EmptyState,
  FieldLabel,
  PageHeader,
  Panel,
  SoftBadge,
  Tabs,
} from "@/components/ui-kit";
import { PanelLoaderStage } from "@/components/ui/panel-loader-stage";
import { SectionLoader } from "@/components/loader";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import {
  consoleApi,
  type ProductQuestionAdmin,
} from "@/lib/api";
import { formatDate } from "@/lib/mock-data";

const STATUS_TABS = [
  { value: "OPEN", label: "Open", view: "open" },
  { value: "ANSWERED", label: "Answered", view: "answered" },
  { value: "REJECTED", label: "Rejected", view: "rejected" },
] as const;

type StatusTab = (typeof STATUS_TABS)[number]["value"];

function resolveStatus(raw: string | null): StatusTab {
  const upper = (raw || "").toUpperCase();
  if (upper === "ANSWERED" || raw === "answered") return "ANSWERED";
  if (upper === "REJECTED" || raw === "rejected") return "REJECTED";
  return "OPEN";
}

function viewForStatus(status: StatusTab): string {
  return STATUS_TABS.find((t) => t.value === status)?.view ?? "open";
}

function statusTone(status: string) {
  if (status === "ANSWERED") return "olive" as const;
  if (status === "REJECTED") return "terracotta" as const;
  return "neutral" as const;
}

function ProductQuestionsInner() {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<StatusTab>(() =>
    resolveStatus(searchParams.get("view") || searchParams.get("tab")),
  );
  const [items, setItems] = useState<ProductQuestionAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  useEffect(() => {
    setStatus(
      resolveStatus(searchParams.get("view") || searchParams.get("tab")),
    );
  }, [searchParams]);

  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    const view = viewForStatus(status);
    if (status === "OPEN") qs.delete("view");
    else qs.set("view", view);
    qs.delete("tab");
    const href = qs.toString()
      ? `/experience/product-questions?${qs.toString()}`
      : "/experience/product-questions";
    router.replace(href, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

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
      <div className="animate-fade-up">
        <PageHeader
          eyebrow="Experience"
          title="Product Q&A"
          description="Answer customer questions on product pages. Email stays staff-only."
        />

        <Panel flush className="overflow-hidden">
          <Tabs
            className="px-2 sm:px-3"
            value={status}
            onChange={(v) => setStatus(v as StatusTab)}
            options={STATUS_TABS.map((t) => ({
              value: t.value,
              label: t.label,
            }))}
          />

          <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:divide-x lg:divide-line">
            <PanelLoaderStage
              loading={loading}
              loaderLabel="Loading questions…"
              stageKey={status}
              minHeight={360}
            >
              {items.length === 0 && !loading ? (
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
                          className={`w-full px-4 py-3 text-left transition ${
                            active
                              ? "bg-[rgba(196,92,62,0.08)]"
                              : "hover:bg-[rgba(148,163,184,0.08)]"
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
            </PanelLoaderStage>

            <div className="min-h-[22rem] border-t border-line p-4 lg:border-t-0">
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
                      This question was rejected and is hidden from the
                      storefront.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>
    </RequireRole>
  );
}

export default function ProductQuestionsPage() {
  return (
    <Suspense
      fallback={
        <SectionLoader
          label="Loading product Q&A…"
          minHeightClass="min-h-[480px]"
        />
      }
    >
      <ProductQuestionsInner />
    </Suspense>
  );
}
