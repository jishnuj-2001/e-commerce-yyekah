"use client";

import type { CollectionSection } from "@/lib/api";
import {
  getTemplate,
  TEMPLATE_LIST,
  type CollectionTemplateId,
} from "@/lib/collection-templates";
import { sectionLabel } from "@/lib/collection-editor-utils";
import { ListSelect } from "@/components/list-controls";
import {
  IconCatalog,
  IconEditorPages,
  IconFrames,
  IconHero,
  IconLooks,
  IconMedia,
} from "@/components/icons";

function railItemClass(selected: boolean) {
  return `flex w-full items-center gap-2.5 rounded-[8px] px-2 py-2 text-left transition ${
    selected
      ? "bg-[var(--accent-soft)] text-ink ring-1 ring-[color-mix(in_srgb,var(--accent)_28%,transparent)]"
      : "text-ink hover:bg-[var(--paper-deep)]"
  }`;
}

export function CollectionPageRail({
  templateId,
  sections,
  selectedIdx,
  onSelect,
}: {
  templateId: CollectionTemplateId;
  sections: CollectionSection[];
  selectedIdx: number;
  onSelect: (idx: number) => void;
}) {
  const tpl = getTemplate(templateId);
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--surface)]">
      <div className="shrink-0 border-b border-line px-3 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
          2 · Section
        </p>
        <p className="mt-0.5 text-[12px] text-ink-soft">Choose a band to edit</p>
      </div>
      <ol className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {sections.map((s, i) => {
          const selected = selectedIdx === i;
          const visible = s.visible !== false;
          const def = tpl.sections.find((d) => d.key === s.key);
          const Icon = sectionIcon(String(s.key || s.type));
          return (
            <li key={String(s.key || i)}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                className={`${railItemClass(selected)} ${visible ? "" : "opacity-45"}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                    selected
                      ? "bg-accent text-white"
                      : "bg-[var(--paper-deep)] text-ink-soft"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">
                    {def?.label || sectionLabel(s, i, templateId)}
                  </span>
                  <span className="block truncate text-[10px] text-muted">
                    {visible ? "On page" : "Hidden"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function sectionIcon(key: string) {
  switch (key) {
    case "hero":
      return IconHero;
    case "stories":
      return IconLooks;
    case "reels":
      return IconFrames;
    case "editions":
      return IconEditorPages;
    case "overview":
      return IconMedia;
    case "shop":
    case "product_rail":
      return IconCatalog;
    default:
      return IconEditorPages;
  }
}

export function CollectionTemplateRail({
  templateId,
  onChange,
}: {
  templateId: CollectionTemplateId;
  onChange?: (id: CollectionTemplateId) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--surface)]">
      <div className="shrink-0 border-b border-line px-3 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
          1 · Template
        </p>
      </div>
      <div className="p-2">
        <ListSelect
          className="w-full"
          value={templateId}
          onChange={(id) => onChange?.(id as CollectionTemplateId)}
          options={TEMPLATE_LIST.map((t) => ({
            value: t.id,
            label: t.name,
          }))}
        />
      </div>
    </div>
  );
}
