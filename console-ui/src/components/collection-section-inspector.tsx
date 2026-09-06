"use client";

import { Button, FieldLabel } from "@/components/ui-kit";
import { S3ImageField } from "@/components/s3-image-field";
import { S3VideoField } from "@/components/s3-video-field";
import { CollectionProductPicker } from "@/components/collection-product-picker";
import type { CollectionGradientSides, CollectionSection } from "@/lib/api";
import {
  CONTENT_POSITION_OPTIONS,
  REVEAL_OPTIONS,
} from "@/lib/collection-editor-utils";
import {
  CRAFT_BODY_MAX,
  CRAFT_HEADING_MAX,
  getTemplate,
} from "@/lib/collection-templates";

type Member = {
  id: string;
  name: string;
  status: string;
  imageUrl?: string | null;
};

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 text-[11px] leading-relaxed text-muted">{children}</p>
  );
}

function ChipRow({
  label,
  hint,
  value,
  options,
  onChange,
  gridCols,
}: {
  label: string;
  hint?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  /** Optional CSS grid columns (e.g. 3 for a 3×3 position pad). */
  gridCols?: number;
}) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      {hint ? <Hint>{hint}</Hint> : null}
      <div
        className={`mt-1.5 gap-1.5 ${
          gridCols
            ? `grid grid-cols-${gridCols}`
            : "flex flex-wrap"
        }`}
        style={
          gridCols
            ? { gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }
            : undefined
        }
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`border px-2.5 py-1 text-[11px] font-medium ${
              value === o.value
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CollectionSectionInspector({
  section,
  onChange,
  members,
  templateId,
  mediaFolder = "collections",
}: {
  section: CollectionSection;
  onChange: (next: CollectionSection) => void;
  members: Member[];
  templateId?: string;
  mediaFolder?: string;
}) {
  const type = String(section.type || "");
  const key = String(section.key || "");
  const tpl = getTemplate(templateId);
  const def = tpl.sections.find((d) => d.key === key);

  function patch(p: Partial<CollectionSection>) {
    onChange({ ...section, ...p, type: section.type, key: section.key });
  }

  const sectionReveal = String(section.reveal || "fade-up");
  const textReveal = String(section.revealText || sectionReveal);
  const mediaReveal = String(section.revealMedia || sectionReveal);
  const sides = (section.gradientSides || {}) as CollectionGradientSides;
  const gallery = Array.isArray(section.galleryUrls)
    ? section.galleryUrls
    : [];
  const cards = Array.isArray(section.cards) ? section.cards : [];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
          {def?.label || "Section"}
        </p>
        <p className="mt-0.5 font-mono text-xs text-ink">
          {key || type} · {tpl.name}
        </p>
        {def?.description ? <Hint>{def.description}</Hint> : null}
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={section.visible !== false}
          onChange={(e) => patch({ visible: e.target.checked })}
        />
        <span>
          Visible on storefront
          <Hint>Hide without deleting content.</Hint>
        </span>
      </label>

      {type === "hero" ? (
        <>
          <label className="block">
            <FieldLabel>Collection name on panel</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
            <Hint>Season tag comes from the collection season identifier.</Hint>
          </label>
          <S3VideoField
            label="Hero video (desktop)"
            kind="desktop"
            folder={mediaFolder}
            value={String(section.videoUrl || "")}
            onChange={(url) => patch({ videoUrl: url })}
          />
          <S3VideoField
            label="Hero video (mobile, optional)"
            kind="mobile"
            folder={mediaFolder}
            value={String(section.mobileVideoUrl || "")}
            onChange={(url) => patch({ mobileVideoUrl: url })}
          />
          <S3ImageField
            label="Fallback image (desktop)"
            value={String(section.imageUrl || "")}
            folder={mediaFolder}
            onChange={(url) => patch({ imageUrl: url })}
            hint="Shown before video loads, or if video is empty."
          />
          <S3ImageField
            label="Fallback image (mobile, optional)"
            value={String(section.mobileImageUrl || "")}
            folder={mediaFolder}
            onChange={(url) => patch({ mobileImageUrl: url })}
            hint="Leave empty to reuse the desktop still."
          />
          <ChipRow
            label="Panel position"
            hint="Glass panel: season, name, explore — horizontal and vertical."
            value={String(section.contentPosition || "left")}
            options={CONTENT_POSITION_OPTIONS}
            gridCols={3}
            onChange={(v) => patch({ contentPosition: v })}
          />
          <div>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
              Gradient fade-in (sides)
            </p>
            <Hint>Soft ink wash from the edges. Toggle each side.</Hint>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ["top", "Top"],
                  ["bottom", "Bottom"],
                  ["left", "Left"],
                  ["right", "Right"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={sides[k] !== false}
                    onChange={(e) =>
                      patch({
                        gradientSides: { ...sides, [k]: e.target.checked },
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <label className="mt-3 block">
              <FieldLabel>Intensity ({sides.intensity ?? 55}%)</FieldLabel>
              <input
                type="range"
                min={20}
                max={80}
                className="mt-1 w-full"
                value={sides.intensity ?? 55}
                onChange={(e) =>
                  patch({
                    gradientSides: {
                      ...sides,
                      intensity: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
          </div>
          <label className="block">
            <FieldLabel>Explore button label</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.ctaLabel || "")}
              onChange={(e) => patch({ ctaLabel: e.target.value })}
              placeholder="Explore Collection"
            />
          </label>
          <label className="block">
            <FieldLabel>Explore link</FieldLabel>
            <input
              className="field mt-1 font-mono text-sm"
              value={String(section.ctaHref || "")}
              onChange={(e) => patch({ ctaHref: e.target.value })}
              placeholder="/shop?collection=AW26"
            />
          </label>
        </>
      ) : null}

      {type === "overview" ? (
        <>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="The season"
            />
          </label>
          <label className="block">
            <FieldLabel>Body</FieldLabel>
            <textarea
              className="field mt-1 min-h-[4.5rem]"
              value={String(section.body || "")}
              onChange={(e) => patch({ body: e.target.value })}
              placeholder="Campaign stills — paced looks across the drop."
            />
          </label>
          <div className="space-y-3 border-t border-line pt-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Overview images (wide)
            </p>
            <Hint>
              Staggered still grid. Empty falls back to product images on the
              storefront.
            </Hint>
            {gallery.map((url, i) => (
              <div key={`${url}-${i}`} className="rounded-[8px] border border-line p-2">
                <S3ImageField
                  label={`Image ${i + 1}`}
                  value={url}
                  folder={mediaFolder}
                  cropRatio={[16, 10]}
                  hint="Wide crop preferred."
                  onChange={(next) => {
                    const g = [...gallery];
                    g[i] = next;
                    patch({ galleryUrls: g.filter(Boolean) });
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    patch({ galleryUrls: gallery.filter((_, j) => j !== i) })
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => patch({ galleryUrls: [...gallery, ""] })}
            >
              Add image
            </Button>
          </div>
        </>
      ) : null}

      {type === "stories" ? (
        <>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label className="block">
            <FieldLabel>Essay</FieldLabel>
            <textarea
              className="field mt-1 min-h-[5rem]"
              value={String(section.body || "")}
              onChange={(e) => patch({ body: e.target.value })}
            />
            <Hint>Shown to the left of the looks carousel. Empty uses the collection subtitle.</Hint>
          </label>
          <div className="space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Looks (4:5 carousel, up to 3)
            </p>
            <Hint>Instagram portraits. Auto-advance on the storefront.</Hint>
            {cards.slice(0, 3).map((card, i) => (
              <div key={i} className="space-y-2 rounded-[8px] border border-line p-2">
                <S3ImageField
                  label={`Look ${i + 1} still`}
                  value={String(card.imageUrl || "")}
                  folder={mediaFolder}
                  cropRatio={[4, 5]}
                  onChange={(imageUrl) => {
                    const next = [...cards];
                    next[i] = { ...card, imageUrl };
                    patch({ cards: next });
                  }}
                />
                <input
                  className="field"
                  placeholder="Caption"
                  value={String(card.title || "")}
                  onChange={(e) => {
                    const next = [...cards];
                    next[i] = { ...card, title: e.target.value };
                    patch({ cards: next });
                  }}
                />
              </div>
            ))}
            {cards.length < 3 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                patch({ cards: [...cards, { imageUrl: "", title: "" }] })
              }
            >
              Add look
            </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {type === "photoshoot" || type === "lookbook" ? (
        <>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <div className="space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Instant stills (up to 6)
            </p>
            <Hint>
              Abstract polaroid scatter — pictures only, no product tiles. 4:5
              stills.
            </Hint>
            {gallery.slice(0, 6).map((url, i) => (
              <div key={`${url}-${i}`} className="rounded-[8px] border border-line p-2">
                <S3ImageField
                  label={`Still ${i + 1}`}
                  value={url}
                  folder={mediaFolder}
                  cropRatio={[4, 5]}
                  hint="4:5 crop applied on upload."
                  onChange={(next) => {
                    const g = [...gallery];
                    g[i] = next;
                    patch({ galleryUrls: g.filter(Boolean) });
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    patch({ galleryUrls: gallery.filter((_, j) => j !== i) })
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
            {gallery.length < 6 ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => patch({ galleryUrls: [...gallery, ""] })}
            >
              Add still
            </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {type === "reels" ? (
        <>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <ChipRow
            label="Video layout"
            hint="Clips loop when in view. Poster still is the fallback."
            value={String(section.aspect || "") === "16/9" ? "16/9" : "9/16"}
            options={[
              { value: "9/16", label: "3× 9:16 row" },
              { value: "16/9", label: "3× 16:9 stack" },
            ]}
            onChange={(aspect) =>
              patch({ aspect: aspect as CollectionSection["aspect"] })
            }
          />
          <div className="space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Frames (video, up to 3)
            </p>
            <Hint>
              {String(section.aspect || "") === "16/9"
                ? "Landscape 16:9 clips stacked vertically."
                : "Portrait 9:16 clips in a horizontal row."}{" "}
              Image only if no clip is set.
            </Hint>
            {[0, 1, 2].map((i) => {
              const card = cards[i] || { imageUrl: "", videoUrl: "" };
              return (
              <div key={i} className="space-y-2 rounded-[8px] border border-line p-2">
                <S3ImageField
                  label={`Frame ${i + 1} poster`}
                  value={String(card.imageUrl || "")}
                  folder={mediaFolder}
                  cropRatio={
                    String(section.aspect || "") === "16/9" ? [16, 9] : [9, 16]
                  }
                  onChange={(imageUrl) => {
                    const next = [0, 1, 2].map(
                      (j) => cards[j] || { imageUrl: "", videoUrl: "" },
                    );
                    next[i] = { ...next[i], imageUrl };
                    patch({ cards: next });
                  }}
                />
                <S3VideoField
                  label={`Frame ${i + 1} video`}
                  folder={mediaFolder}
                  kind={
                    String(section.aspect || "") === "16/9" ? "desktop" : "mobile"
                  }
                  value={String(card.videoUrl || "")}
                  onChange={(videoUrl) => {
                    const next = [0, 1, 2].map(
                      (j) => cards[j] || { imageUrl: "", videoUrl: "" },
                    );
                    next[i] = { ...next[i], videoUrl };
                    patch({ cards: next });
                  }}
                />
              </div>
              );
            })}
          </div>
        </>
      ) : null}

      {type === "craft_notes" ? (
        <>
          <label className="block">
            <FieldLabel>Essay title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label className="block">
            <FieldLabel>Essay</FieldLabel>
            <textarea
              className="field mt-1 min-h-[5rem]"
              value={String(section.body || "")}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
          <S3ImageField
            label="Craft still (4:5)"
            value={String(section.imageUrl || "")}
            folder={mediaFolder}
            cropRatio={[4, 5]}
            onChange={(url) => patch({ imageUrl: url })}
          />
          <S3VideoField
            label="Craft loop (optional)"
            folder={mediaFolder}
            kind="desktop"
            value={String(section.videoUrl || "")}
            onChange={(url) => patch({ videoUrl: url })}
          />
          <ChipRow
            label="Card playback"
            hint="Cards and the note on the right rotate together. Dots pause autoplay."
            value={section.craftMode === "manual" ? "manual" : "auto"}
            options={[
              { value: "auto", label: "Auto" },
              { value: "manual", label: "Manual only" },
            ]}
            onChange={(v) => patch({ craftMode: v })}
          />
          <div className="space-y-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Cards (1:1)
            </p>
            <Hint>
              Square crop on upload. Title and description sit on the image.
            </Hint>
            {cards.map((card, i) => (
              <div key={i} className="space-y-2 rounded-[8px] border border-line p-2">
                <S3ImageField
                  label={`Card ${i + 1} image`}
                  value={String(card.imageUrl || "")}
                  folder={mediaFolder}
                  cropRatio={[1, 1]}
                  hint="1:1 crop applied on upload."
                  onChange={(imageUrl) => {
                    const next = [...cards];
                    next[i] = { ...next[i], imageUrl };
                    patch({ cards: next });
                  }}
                />
                <label className="block">
                  <FieldLabel>
                    Title on card ({String(card.title || "").length}/
                    {CRAFT_HEADING_MAX})
                  </FieldLabel>
                  <input
                    className="field mt-1"
                    maxLength={CRAFT_HEADING_MAX}
                    value={String(card.title || "")}
                    onChange={(e) => {
                      const next = [...cards];
                      next[i] = { ...next[i], title: e.target.value };
                      patch({ cards: next });
                    }}
                  />
                </label>
                <label className="block">
                  <FieldLabel>
                    Description on card ({String(card.body || "").length}/
                    {CRAFT_BODY_MAX})
                  </FieldLabel>
                  <textarea
                    className="field mt-1 min-h-[64px]"
                    maxLength={CRAFT_BODY_MAX}
                    value={String(card.body || "")}
                    onChange={(e) => {
                      const next = [...cards];
                      next[i] = { ...next[i], body: e.target.value };
                      patch({ cards: next });
                    }}
                  />
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    patch({ cards: cards.filter((_, j) => j !== i) })
                  }
                >
                  Remove card
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                patch({
                  cards: [...cards, { imageUrl: "", title: "", body: "" }],
                })
              }
            >
              Add card
            </Button>
          </div>
          <div className="space-y-3 border-t border-line pt-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Text carousel (auto)
            </p>
            <Hint>
              Sits beside the cards. No controls — heading and body rotate with
              transitions. Max {CRAFT_HEADING_MAX} / {CRAFT_BODY_MAX} chars.
            </Hint>
            {(Array.isArray(section.textSlides) ? section.textSlides : []).map(
              (slide, i) => (
                <div
                  key={i}
                  className="space-y-2 rounded-[8px] border border-line p-2"
                >
                  <label className="block">
                    <FieldLabel>
                      Heading ({String(slide.heading || "").length}/
                      {CRAFT_HEADING_MAX})
                    </FieldLabel>
                    <input
                      className="field mt-1"
                      maxLength={CRAFT_HEADING_MAX}
                      value={String(slide.heading || "")}
                      onChange={(e) => {
                        const next = [
                          ...(Array.isArray(section.textSlides)
                            ? section.textSlides
                            : []),
                        ];
                        next[i] = { ...next[i], heading: e.target.value };
                        patch({ textSlides: next });
                      }}
                    />
                  </label>
                  <label className="block">
                    <FieldLabel>
                      Body ({String(slide.body || "").length}/{CRAFT_BODY_MAX})
                    </FieldLabel>
                    <textarea
                      className="field mt-1 min-h-[72px]"
                      maxLength={CRAFT_BODY_MAX}
                      value={String(slide.body || "")}
                      onChange={(e) => {
                        const next = [
                          ...(Array.isArray(section.textSlides)
                            ? section.textSlides
                            : []),
                        ];
                        next[i] = { ...next[i], body: e.target.value };
                        patch({ textSlides: next });
                      }}
                    />
                  </label>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      patch({
                        textSlides: (
                          Array.isArray(section.textSlides)
                            ? section.textSlides
                            : []
                        ).filter((_, j) => j !== i),
                      })
                    }
                  >
                    Remove slide
                  </Button>
                </div>
              ),
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                patch({
                  textSlides: [
                    ...(Array.isArray(section.textSlides)
                      ? section.textSlides
                      : []),
                    { heading: "", body: "" },
                  ],
                })
              }
            >
              Add text slide
            </Button>
          </div>
        </>
      ) : null}

      {type === "product_rail" || type === "cta_band" ? (
        <>
          <label className="block">
            <FieldLabel>Title</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.title || "")}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <label className="block">
            <FieldLabel>Body</FieldLabel>
            <textarea
              className="field mt-1 min-h-[3.5rem]"
              value={String(section.body || "")}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
          <label className="block">
            <FieldLabel>Button label</FieldLabel>
            <input
              className="field mt-1"
              value={String(section.ctaLabel || "")}
              onChange={(e) => patch({ ctaLabel: e.target.value })}
            />
          </label>
          <label className="block">
            <FieldLabel>Button link</FieldLabel>
            <input
              className="field mt-1 font-mono text-sm"
              value={String(section.ctaHref || "")}
              onChange={(e) => patch({ ctaHref: e.target.value })}
            />
          </label>
          {type === "product_rail" ? (
            <CollectionProductPicker
              mode="members"
              members={members}
              productIds={
                Array.isArray(section.productIds) ? section.productIds : []
              }
              onChange={(productIds) => patch({ productIds })}
              label="Products"
              hint="Empty uses every collection member."
            />
          ) : null}
        </>
      ) : null}

      <div className="space-y-4 border-t border-line pt-4">
        <ChipRow
          label="Section transition"
          hint="When the band scrolls into view."
          value={sectionReveal}
          options={REVEAL_OPTIONS}
          onChange={(v) => patch({ reveal: v })}
        />
        <ChipRow
          label="Text transition"
          value={textReveal}
          options={REVEAL_OPTIONS}
          onChange={(v) => patch({ revealText: v })}
        />
        <ChipRow
          label="Media transition"
          value={mediaReveal}
          options={REVEAL_OPTIONS}
          onChange={(v) => patch({ revealMedia: v })}
        />
      </div>
    </div>
  );
}
