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
  onTitleChange: (v: string) => void;
  onPublishAtChange: (v: string) => void;
  onSave: () => void;
  onPreview: () => void;
  onPublish: () => void;
  onSchedule: () => void;
  onReset: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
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
    <header
      className="canva-editor-topbar flex h-12 shrink-0 items-center gap-3 px-3"
      data-dirty={dirty ? "true" : "false"}
      data-saving={saving ? "true" : "false"}
    >
      <Link
        href={ROUTES.collections}
        className="canva-icon-btn"
        aria-label="Back to collections"
      >
        <IconEditorBack className="h-4 w-4" />
      </Link>

      <div className="min-w-0 flex-1">
        <input
          className="w-full min-w-0 bg-transparent text-sm font-medium text-white outline-none placeholder:text-white/35"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Untitled collection"
          aria-label="Collection name"
        />
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] text-white/40">/{slug}</span>
          <SoftBadge tone={statusTone(liveStatus)}>{liveStatus}</SoftBadge>
          {hasPendingDraft ? (
            <SoftBadge tone="gold">Unpublished</SoftBadge>
          ) : null}
          <span
            aria-live="polite"
            className={`text-[10px] ${
              saveFailed
                ? "text-red-300"
                : dirty
                  ? "text-amber-200/90"
                  : "text-white/40"
            }`}
          >
            {saveLabel({ saving, saveFailed, dirty })}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          className="canva-icon-btn"
          disabled={busy}
          onClick={onPreview}
          aria-label="Preview"
          title="Preview"
        >
          <IconEditorPreview className="h-4 w-4" />
        </button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || (!dirty && !saveFailed)}
          loading={saving && !busy}
          onClick={onSave}
          className="!h-10"
        >
          <IconEditorSave className="h-3.5 w-3.5" />
          Save
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={onPublish}
          className="!h-10"
        >
          <IconEditorPublish className="h-3.5 w-3.5" />
          Publish
        </Button>
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            className="canva-icon-btn"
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
            <div className="canva-editor-menu absolute right-0 top-[calc(100%+6px)] z-50 w-56 overflow-hidden">
              {scheduleOpen ? (
                <div className="space-y-2 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-white/50">
                    Schedule (IST)
                  </p>
                  <input
                    type="datetime-local"
                    className="field mt-1 w-full bg-white text-ink"
                    value={publishAt}
                    onChange={(e) => onPublishAtChange(e.target.value)}
                  />
                  <Button
                    size="sm"
                    disabled={busy || !publishAt}
                    onClick={() => {
                      onSchedule();
                      setMoreOpen(false);
                      setScheduleOpen(false);
                    }}
                  >
                    Schedule publish
                  </Button>
                </div>
              ) : (
                <div className="py-1">
                  <button
                    type="button"
                    className="canva-editor-menu-item"
                    onClick={() => setScheduleOpen(true)}
                  >
                    <IconEditorSchedule className="h-4 w-4" />
                    Schedule
                  </button>
                  <button
                    type="button"
                    className="canva-editor-menu-item"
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
