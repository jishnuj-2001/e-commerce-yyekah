"use client";

import type { CollectionSection } from "@/lib/api";
import {
  getTemplate,
  type CollectionTemplateId,
} from "@/lib/collection-templates";
import { sectionLabel } from "@/lib/collection-editor-utils";
import { IconEditorDesktop, IconEditorMobile } from "@/components/icons";

type PreviewProduct = {
  id: string;
  name: string;
  imageUrl?: string;
  priceLabel?: string;
};

type Props = {
  templateId: CollectionTemplateId;
  sections: CollectionSection[];
  selectedIdx: number;
  onSelect: (idx: number) => void;
  onToggleVisible: (idx: number) => void;
  title: string;
  subtitle: string;
  periodCode: string;
  products?: PreviewProduct[];
  zoom: number;
  onZoomChange: (z: number) => void;
  device: "desktop" | "mobile";
  onDeviceChange: (d: "desktop" | "mobile") => void;
};

function artboardPanelClass(pos: string | undefined): string {
  const v = String(pos || "left").toLowerCase();
  const vert = v.includes("top")
    ? "items-start"
    : v.includes("bottom")
      ? "items-end"
      : "items-center";
  const horiz =
    v === "center" || v.endsWith("-center")
      ? "justify-center"
      : v.includes("right")
        ? "justify-end"
        : "justify-start";
  return `${vert} ${horiz}`;
}

function thumbFor(section: CollectionSection): string {
  if (String(section.imageUrl || "").trim()) return String(section.imageUrl);
  const gallery = Array.isArray(section.galleryUrls) ? section.galleryUrls : [];
  if (gallery[0]) return String(gallery[0]);
  const cards = Array.isArray(section.cards) ? section.cards : [];
  if (cards[0]?.imageUrl) return String(cards[0].imageUrl);
  return "";
}

function HeroArtboard({
  section,
  title,
  subtitle,
  periodCode,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  title: string;
  subtitle: string;
  periodCode: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const img =
    String(section.imageUrl || "").trim() ||
    String(section.mobileImageUrl || "").trim();
  const name = String(section.title || title || "").trim() || "Collection name";
  const body = String(section.body || subtitle || "").trim();
  const season = periodCode.trim();
  const cta = String(section.ctaLabel || "Explore Collection").trim();
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="relative aspect-[16/10] w-full bg-ink">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-ink to-ink/70">
            <span className="text-[11px] uppercase tracking-[0.2em] text-white/40">
              Drop hero image
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/15 to-transparent" />
        <div
          className={`absolute inset-0 flex p-5 sm:p-7 ${artboardPanelClass(section.contentPosition)}`}
        >
          <div className="canva-glass-chip max-w-[58%] px-4 py-4">
            {season ? (
              <p className="text-[9px] uppercase tracking-[0.35em] text-white/70">
                {season}
              </p>
            ) : (
              <p className="text-[9px] uppercase tracking-[0.35em] text-white/35">
                Season
              </p>
            )}
            <p className="mt-1.5 font-serif text-xl tracking-tight text-white sm:text-2xl">
              {name}
            </p>
            {body ? (
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-white/75">
                {body}
              </p>
            ) : null}
            <p className="mt-3 text-[10px] font-medium uppercase tracking-[0.16em] text-white/90">
              {cta}
            </p>
          </div>
        </div>
      </div>
      <span className="canva-artboard-label">Hero</span>
    </button>
  );
}

function OverviewArtboard({
  section,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  selected: boolean;
  onSelect: () => void;
}) {
  const gallery = (
    Array.isArray(section.galleryUrls) ? section.galleryUrls : []
  )
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  const still = gallery[0] || String(section.imageUrl || "").trim();
  const title = String(section.title || "").trim() || "Overview title";
  const body = String(section.body || "").trim();
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="bg-white px-6 py-8 sm:px-10">
        <div className="relative mx-auto aspect-[16/10] w-[75%] overflow-hidden bg-[var(--paper-deep)]">
          {still ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={still} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-[10px] uppercase tracking-wide text-muted">
              Wide overview
            </span>
          )}
          <div className="absolute bottom-3 left-3 max-w-[70%] rounded-sm bg-white/20 px-3 py-2 backdrop-blur-md">
            <p className="font-serif text-sm text-white">{title}</p>
            {body ? (
              <p className="mt-1 line-clamp-2 text-[10px] text-white/80">{body}</p>
            ) : null}
          </div>
          {gallery.length > 1 ? (
            <span className="absolute right-2 top-2 rounded bg-ink/70 px-1.5 py-0.5 text-[9px] text-white">
              {gallery.length} frames
            </span>
          ) : null}
        </div>
      </div>
      <span className="canva-artboard-label">Overview</span>
    </button>
  );
}

function stillsFromSection(section: CollectionSection, max: number): string[] {
  const cards = Array.isArray(section.cards) ? section.cards : [];
  const fromCards = cards
    .map((c) => String(c.imageUrl || "").trim())
    .filter(Boolean);
  const gallery = (Array.isArray(section.galleryUrls) ? section.galleryUrls : [])
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  const hero = String(section.imageUrl || "").trim();
  return [...new Set([...fromCards, ...(hero ? [hero] : []), ...gallery])].slice(
    0,
    max,
  );
}

function LooksArtboard({
  section,
  subtitle,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  subtitle: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const stills = stillsFromSection(section, 3);
  const title = String(section.title || "").trim() || "Looks";
  const body = String(section.body || subtitle || "").trim();
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="grid grid-cols-12 items-center gap-4 bg-white px-5 py-6 sm:gap-8 sm:px-8">
        <div className="col-span-5">
          <p className="text-[9px] uppercase tracking-[0.32em] text-ink/40">
            {title}
          </p>
          {body ? (
            <p className="mt-3 line-clamp-4 text-[11px] leading-relaxed text-ink/60">
              {body}
            </p>
          ) : (
            <p className="mt-3 text-[11px] text-muted">Essay beside 4:5 looks</p>
          )}
        </div>
        <div className="col-span-7">
          <div className="mx-auto aspect-[4/5] w-[58%] overflow-hidden bg-[var(--paper-deep)]">
            {stills[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={stills[0]} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-[10px] uppercase tracking-wide text-muted">
                4:5 look
              </span>
            )}
          </div>
        </div>
      </div>
      <span className="canva-artboard-label">Looks</span>
    </button>
  );
}

function FramesArtboard({
  section,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  selected: boolean;
  onSelect: () => void;
}) {
  const cards = Array.isArray(section.cards) ? section.cards : [];
  const slots = [0, 1, 2].map((i) => ({
    imageUrl: String(cards[i]?.imageUrl || "").trim(),
    videoUrl: String(cards[i]?.videoUrl || "").trim(),
  }));
  const stack = String(section.aspect || "") === "16/9";
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="bg-white px-4 py-5 sm:px-6">
        <p className="mb-3 text-[9px] uppercase tracking-[0.32em] text-ink/40">
          Frames
        </p>
        <div
          className={
            stack ? "flex flex-col gap-1.5" : "grid grid-cols-3 gap-1.5"
          }
        >
          {slots.map((slot, i) => (
            <div
              key={i}
              className={`relative overflow-hidden bg-[var(--paper-deep)] ${
                stack ? "aspect-video" : "aspect-[9/16]"
              }`}
            >
              {slot.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={slot.imageUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="flex h-full items-center justify-center px-2 text-center text-[9px] uppercase tracking-wide text-muted">
                  {stack ? "16:9 video" : "9:16 video"}
                </span>
              )}
              {slot.videoUrl ? (
                <span className="absolute left-1 top-1 rounded bg-ink/75 px-1 py-0.5 text-[8px] uppercase tracking-wide text-white">
                  Video
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <span className="canva-artboard-label">
        {stack ? "Frames · 16:9 stack" : "Frames · 9:16 row"}
      </span>
    </button>
  );
}

function LookbookArtboard({
  section,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  selected: boolean;
  onSelect: () => void;
}) {
  const gallery = (
    Array.isArray(section.galleryUrls) ? section.galleryUrls : []
  )
    .map((u) => String(u || "").trim())
    .filter(Boolean);
  const stills = (gallery.length ? gallery : stillsFromSection(section, 6)).slice(
    0,
    6,
  );
  const pads = stills.length ? stills : ["", "", ""];
  const tilts = [-5, 4, -3, 5, -4, 3];
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="bg-white px-4 py-6 sm:px-8">
        <p className="mb-4 text-[9px] uppercase tracking-[0.32em] text-ink/40">
          Lookbook
        </p>
        <div className="grid grid-cols-3 items-end gap-3">
          {pads.map((src, i) => (
            <div
              key={`${src}-${i}`}
              className="bg-white p-1 pb-4 shadow-sm"
              style={{ transform: `rotate(${tilts[i % tilts.length]}deg)` }}
            >
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="aspect-[4/5] w-full object-cover" />
              ) : (
                <span className="flex aspect-[4/5] items-center justify-center bg-[var(--paper-deep)] text-[9px] uppercase tracking-wide text-muted">
                  Instant still
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <span className="canva-artboard-label">Lookbook</span>
    </button>
  );
}

function CraftArtboard({
  section,
  selected,
  onSelect,
}: {
  section: CollectionSection;
  selected: boolean;
  onSelect: () => void;
}) {
  const cards = (Array.isArray(section.cards) ? section.cards : []).filter(
    (c) => String(c.imageUrl || "").trim() || String(c.title || "").trim(),
  );
  const slides = (Array.isArray(section.textSlides) ? section.textSlides : []).filter(
    (s) => String(s.heading || "").trim() || String(s.body || "").trim(),
  );
  const front = cards[0];
  const slide = slides[0];
  const hidden = section.visible === false;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`canva-artboard-block relative w-full overflow-hidden text-left ${
        selected ? "is-selected" : ""
      } ${hidden ? "opacity-50" : ""}`}
    >
      <div className="flex items-center justify-center gap-6 bg-white px-4 py-8 sm:gap-10 sm:px-8">
        <div className="relative h-36 w-36 shrink-0 overflow-hidden bg-[var(--paper-deep)] shadow-md sm:h-40 sm:w-40">
          {front?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={String(front.imageUrl)}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : null}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/75 to-transparent px-2 pb-2 pt-6">
            <p className="truncate text-[11px] text-white">
              {String(front?.title || "Card title")}
            </p>
          </div>
          {cards.length > 1 ? (
            <span className="absolute right-1 top-1 rounded bg-white/90 px-1 text-[9px] text-ink">
              {cards.length}
            </span>
          ) : null}
        </div>
        <div className="canva-glass-chip min-h-[5.5rem] w-full max-w-[11rem] px-3 py-3 text-ink">
          <p className="font-serif text-[15px] tracking-tight">
            {String(slide?.heading || "Heading")}
          </p>
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-ink/65">
            {String(slide?.body || "Auto text slide beside cards.")}
          </p>
        </div>
      </div>
      <span className="canva-artboard-label">Cards</span>
    </button>
  );
}

/**
 * Canva-style center artboard — visual magazine pages, not a list form.
 */
export function CollectionBlueprint({
  templateId,
  sections,
  selectedIdx,
  onSelect,
  onToggleVisible,
  title,
  subtitle,
  periodCode,
  zoom,
  onZoomChange,
  device,
  onDeviceChange,
}: Props) {
  const tpl = getTemplate(templateId);
  const widthCls =
    device === "mobile" ? "max-w-[390px]" : "max-w-[920px]";

  return (
    <div className="canva-workspace flex h-full min-h-0 flex-col">
      <div className="canva-workspace-toolbar shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onDeviceChange("desktop")}
            className={`canva-icon-btn ${device === "desktop" ? "is-active" : ""}`}
            aria-label="Desktop artboard"
            title="Desktop"
          >
            <IconEditorDesktop className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDeviceChange("mobile")}
            className={`canva-icon-btn ${device === "mobile" ? "is-active" : ""}`}
            aria-label="Mobile artboard"
            title="Mobile"
          >
            <IconEditorMobile className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="canva-zoom-btn"
            onClick={() => onZoomChange(Math.max(60, zoom - 10))}
            aria-label="Zoom out"
          >
            −
          </button>
          <span className="min-w-[3rem] text-center text-[11px] tabular-nums text-white/55">
            {zoom}%
          </span>
          <button
            type="button"
            className="canva-zoom-btn"
            onClick={() => onZoomChange(Math.min(140, zoom + 10))}
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="canva-zoom-btn ml-1 px-2"
            onClick={() => onZoomChange(100)}
          >
            Fit
          </button>
        </div>
        <p className="hidden text-[11px] text-white/45 sm:block">
          {tpl.name}
        </p>
      </div>

      <div className="canva-workspace-stage min-h-0 flex-1 overflow-auto">
        <div
          className={`mx-auto w-full ${widthCls} origin-top py-8 transition-transform`}
          style={{ transform: `scale(${zoom / 100})` }}
        >
          <div className="mb-4 flex items-end justify-between gap-3 px-1">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/45">
                Artboard
              </p>
              <p className="mt-0.5 text-sm font-medium text-white">
                {title || "Untitled collection"}
                {periodCode ? (
                  <span className="ml-2 font-mono text-[11px] text-white/50">
                    {periodCode}
                  </span>
                ) : null}
              </p>
            </div>
            {sections[selectedIdx] ? (
              <button
                type="button"
                onClick={() => onToggleVisible(selectedIdx)}
                className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-white"
              >
                {sections[selectedIdx].visible === false
                  ? "Show page"
                  : "Hide page"}
              </button>
            ) : null}
          </div>

          <div className="canva-artboard-stack space-y-5">
            {sections.map((s, i) => {
              const type = String(s.type || "");
              const selected = selectedIdx === i;
              if (type === "hero") {
                return (
                  <HeroArtboard
                    key={String(s.key || i)}
                    section={s}
                    title={title}
                    subtitle={subtitle}
                    periodCode={periodCode}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              if (type === "overview") {
                return (
                  <OverviewArtboard
                    key={String(s.key || i)}
                    section={s}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              if (type === "stories") {
                return (
                  <LooksArtboard
                    key={String(s.key || i)}
                    section={s}
                    subtitle={subtitle}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              if (type === "reels" || type === "video") {
                return (
                  <FramesArtboard
                    key={String(s.key || i)}
                    section={s}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              if (type === "photoshoot" || type === "lookbook" || type === "lookbook_grid") {
                return (
                  <LookbookArtboard
                    key={String(s.key || i)}
                    section={s}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              if (type === "craft_notes") {
                return (
                  <CraftArtboard
                    key={String(s.key || i)}
                    section={s}
                    selected={selected}
                    onSelect={() => onSelect(i)}
                  />
                );
              }
              return (
                <button
                  key={String(s.key || i)}
                  type="button"
                  onClick={() => onSelect(i)}
                  className={`canva-artboard-block w-full bg-white p-6 text-left ${
                    selected ? "is-selected" : ""
                  }`}
                >
                  <p className="text-sm font-medium text-ink">
                    {sectionLabel(s, i, templateId)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">{String(s.type)}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Left pages rail thumbs for Canva layout. */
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
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line px-3 py-2.5">
        <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
          Pages
        </p>
        <p className="mt-0.5 text-[11px] text-muted">{tpl.name}</p>
      </div>
      <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {sections.map((s, i) => {
          const thumb = thumbFor(s);
          const selected = selectedIdx === i;
          const visible = s.visible !== false;
          const def = tpl.sections.find((d) => d.key === s.key);
          return (
            <li key={String(s.key || i)}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                className={`canva-page-thumb w-full text-left ${
                  selected ? "is-selected" : ""
                } ${visible ? "" : "opacity-50"}`}
              >
                <div className="relative aspect-[4/3] overflow-hidden rounded-[6px] bg-[var(--paper-deep)]">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-[9px] uppercase tracking-wide text-muted">
                      {def?.label || s.type}
                    </span>
                  )}
                  <span className="absolute left-1.5 top-1.5 rounded bg-ink/75 px-1.5 py-0.5 text-[9px] font-medium text-white">
                    {i + 1}
                  </span>
                </div>
                <p className="mt-1.5 truncate px-0.5 text-[11px] font-medium text-ink">
                  {sectionLabel(s, i, templateId)}
                </p>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
