"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, SoftBadge } from "@/components/ui-kit";
import {
  IconEditorBack,
  IconEditorMore,
  IconEditorPreview,
  IconEditorPublish,
  IconEditorReset,
  IconEditorSave,
  IconEditorSchedule,
} from "@/components/icons";
import { ROUTES } from "@/lib/routes";

function statusTone(
  status: string,
): "olive" | "terracotta" | "neutral" | "gold" {
  if (status === "LIVE") return "olive";
  if (status === "ARCHIVED") return "terracotta";
  if (status === "SCHEDULED") return "gold";
  return "neutral";
}

function saveLabel(opts: {
  saving: boolean;
  saveFailed: boolean;
  dirty: boolean;
}) {
  if (opts.saving) return "Saving…";
  if (opts.saveFailed) return "Save failed";
  if (opts.dirty) return "Unsaved";
  return "Saved to draft";
}

export function CollectionEditorTopbar({
  title,
  slug,
  liveStatus,
  hasPendingDraft,
  dirty,
  saving,
  saveFailed,
  busy,
  publishAt,
  featuredOnHome,
  currentHomeTitle,
  onTitleChange,
  onPublishAtChange,
  onSave,
  onPreview,
  onPublish,
  onSchedule,
  onReset,
}: {
  title: string;
  slug: string;
  liveStatus: string;
  hasPendingDraft: boolean;
  dirty: boolean;
  saving: boolean;
  saveFailed: boolean;
  busy: boolean;
  publishAt: string;
  featuredOnHome: boolean;
  currentHomeTitle: string | null;
  onTitleChange: (v: string) => void;
  onPublishAtChange: (v: string) => void;
  onSave: () => void;
  onPreview: () => void;
  onPublish: () => void;
  onSchedule: (featuredOnHome: boolean) => void;
  onReset: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [featureOnGoLive, setFeatureOnGoLive] = useState(true);
  const moreRef = useRef<HTMLDivElement>(null);
  const resetLabel =
    liveStatus === "LIVE" ? "Reset to live" : "Discard draft";

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!moreRef.current?.contains(e.target as Node)) {
        setMoreOpen(false);
        setScheduleOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <header className="console-topbar flex h-[var(--topbar-h)] shrink-0 items-center gap-3 border-b border-line px-3 sm:px-4">
      <Link
        href={ROUTES.collections}
        className="editor-icon-btn"
        aria-label="Back to collections"
      >
        <IconEditorBack className="h-4 w-4" />
      </Link>

      <div className="min-w-0 flex-1">
        <input
          className="w-full min-w-0 bg-transparent text-sm font-semibold text-ink outline-none placeholder:text-muted"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Untitled collection"
          aria-label="Collection name"
        />
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] text-muted">/{slug}</span>
          <SoftBadge tone={statusTone(liveStatus)}>{liveStatus}</SoftBadge>
          {liveStatus === "LIVE" && featuredOnHome ? (
            <SoftBadge tone="olive">On home</SoftBadge>
          ) : featuredOnHome ? (
            <span className="text-[10px] text-muted">
              Will replace
              {currentHomeTitle ? ` “${currentHomeTitle}”` : " current"} on home
              when live
            </span>
          ) : null}
          {hasPendingDraft ? (
            <SoftBadge tone="gold">Unpublished</SoftBadge>
          ) : null}
          <span
            aria-live="polite"
            className={`text-[10px] ${
              saveFailed
                ? "text-[var(--danger)]"
                : dirty
                  ? "text-[var(--gold-dim)]"
                  : "text-muted"
            }`}
          >
            {saveLabel({ saving, saveFailed, dirty })}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="editor-icon-btn"
          disabled={busy}
          onClick={onPreview}
          aria-label="Preview on storefront"
          title="Preview on storefront"
        >
          <IconEditorPreview className="h-4 w-4" />
        </button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || (!dirty && !saveFailed)}
          loading={saving && !busy}
          onClick={onSave}
        >
          <IconEditorSave className="h-3.5 w-3.5" />
          Save
        </Button>
        <Button size="sm" disabled={busy} onClick={onPublish}>
          <IconEditorPublish className="h-3.5 w-3.5" />
          Publish
        </Button>
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            className={`editor-icon-btn ${moreOpen ? "is-open" : ""}`}
            aria-label="More actions"
            aria-expanded={moreOpen}
            onClick={() => {
              setMoreOpen((v) => !v);
              setScheduleOpen(false);
            }}
          >
            <IconEditorMore className="h-4 w-4" />
          </button>
          {moreOpen ? (
            <div className="user-menu absolute right-0 top-[calc(100%+8px)] z-50 w-60">
              {scheduleOpen ? (
                <div className="space-y-2 p-2">
                  <p className="px-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                    Schedule (IST)
                  </p>
                  <input
                    type="datetime-local"
                    className="field w-full"
                    value={publishAt}
                    onChange={(e) => onPublishAtChange(e.target.value)}
                  />
                  <label className="flex items-start gap-2 px-1 text-[12px] text-ink">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={featureOnGoLive}
                      onChange={(e) => setFeatureOnGoLive(e.target.checked)}
                    />
                    <span>
                      Feature on home when it goes live
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {currentHomeTitle
                          ? `Replaces “${currentHomeTitle}” on home at the scheduled time.`
                          : "Becomes the home magazine at the scheduled time."}
                      </span>
                    </span>
                  </label>
                  <Button
                    size="sm"
                    disabled={busy || !publishAt}
                    onClick={() => {
                      onSchedule(featureOnGoLive);
                      setMoreOpen(false);
                      setScheduleOpen(false);
                    }}
                  >
                    Schedule publish
                  </Button>
                </div>
              ) : (
                <div className="py-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFeatureOnGoLive(true);
                      setScheduleOpen(true);
                    }}
                  >
                    <IconEditorSchedule className="h-4 w-4" />
                    Schedule
                  </button>
                  <button
                    type="button"
                    disabled={busy || !hasPendingDraft}
                    onClick={() => {
                      setMoreOpen(false);
                      onReset();
                    }}
                  >
                    <IconEditorReset className="h-4 w-4" />
                    {resetLabel}
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
