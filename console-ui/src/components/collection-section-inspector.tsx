"use client";

import { Button, FieldLabel } from "@/components/ui-kit";
import { ListSelect } from "@/components/list-controls";
import { S3ImageField } from "@/components/s3-image-field";
import { S3VideoField } from "@/components/s3-video-field";
import { CollectionProductPicker } from "@/components/collection-product-picker";
import {
  InspectorGroup,
  VisibilityToggle,
} from "@/components/collection-inspector-groups";
import type { CollectionSection } from "@/lib/api";
import {
  FRAMES_MAX,
  LOOKS_MAX,
  OVERVIEW_MAX,
  SHOP_MAX,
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

function OpensProductSelect({
  value,
  members,
  fallbackIndex,
  onChange,
}: {
  value: string;
  members: Member[];
  fallbackIndex: number;
  onChange: (productId: string) => void;
}) {
  const fallback = members[fallbackIndex];
  return (
    <label className="block">
      <FieldLabel>Opens product</FieldLabel>
      <ListSelect
        className="mt-1 w-full"
        value={value}
        onChange={onChange}
        searchable
        options={[
          {
            value: "",
            label: fallback
              ? `Default · ${fallback.name}`
              : "Default · collection member",
            imageUrl: fallback?.imageUrl ?? null,
          },
          ...members.map((m) => ({
            value: m.id,
            label: m.name,
            detail: m.status,
            imageUrl: m.imageUrl ?? null,
          })),
        ]}
      />
    </label>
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

  const gallery = Array.isArray(section.galleryUrls)
    ? section.galleryUrls
    : [];
  const cards = Array.isArray(section.cards) ? section.cards : [];

  return (
    <div className="space-y-1">
      <div className="pb-3">
        <p className="text-[15px] font-medium text-ink">
          {def?.label || "Section"}
        </p>
        {def?.description ? <Hint>{def.description}</Hint> : null}
        <div className="mt-3">
          <VisibilityToggle
            on={section.visible !== false}
            onChange={(visible) => patch({ visible })}
          />
        </div>
      </div>

      {type === "hero" ? (
        <>
          <InspectorGroup title="Content">
            <label className="block">
              <FieldLabel>Collection name on panel</FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
              />
              <Hint>Season tag comes from the collection season identifier.</Hint>
            </label>
            <label className="block">
              <FieldLabel>Panel copy</FieldLabel>
              <textarea
                className="field mt-1 min-h-[4.5rem]"
                value={String(section.body || "")}
                onChange={(e) => patch({ body: e.target.value })}
                placeholder="Plant indigo, madder, and bandhani on Indian cotton."
              />
              <Hint>
                Shown on the film, under the name. Empty falls back to the
                collection subtitle.
              </Hint>
            </label>
            <label className="block">
              <FieldLabel>Panel position</FieldLabel>
              <ListSelect
                className="mt-1 w-full"
                value={String(section.contentPosition || "bottom-left")}
                onChange={(contentPosition) => patch({ contentPosition })}
                options={[
                  { value: "bottom-left", label: "Bottom left" },
                  { value: "bottom-center", label: "Bottom center" },
                  { value: "bottom-right", label: "Bottom right" },
                  { value: "left", label: "Middle left" },
                  { value: "center", label: "Center" },
                  { value: "right", label: "Middle right" },
                  { value: "top-left", label: "Top left" },
                  { value: "top-center", label: "Top center" },
                  { value: "top-right", label: "Top right" },
                ]}
              />
            </label>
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
            {(Array.isArray(section.buttons) ? section.buttons : []).map(
              (b, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-2">
                  <input
                    className="field"
                    placeholder="Extra button"
                    value={String(b.label || "")}
                    onChange={(e) => {
                      const buttons = [
                        ...(Array.isArray(section.buttons)
                          ? section.buttons
                          : []),
                      ];
                      buttons[i] = { ...b, label: e.target.value };
                      patch({ buttons });
                    }}
                  />
                  <input
                    className="field font-mono text-sm"
                    placeholder="/shop"
                    value={String(b.href || "")}
                    onChange={(e) => {
                      const buttons = [
                        ...(Array.isArray(section.buttons)
                          ? section.buttons
                          : []),
                      ];
                      buttons[i] = { ...b, href: e.target.value };
                      patch({ buttons });
                    }}
                  />
                </div>
              ),
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                patch({
                  buttons: [
                    ...(Array.isArray(section.buttons) ? section.buttons : []),
                    { label: "", href: "" },
                  ],
                })
              }
            >
              Add extra button
            </Button>
            <Hint>
              Extra links sit beside Explore on the hero. They print on the live
              magazine.
            </Hint>
          </InspectorGroup>
          <InspectorGroup title="Media">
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
          </InspectorGroup>
        </>
      ) : null}

      {type === "overview" ? (
        <>
          <InspectorGroup title="Content">
            <label className="block">
              <FieldLabel>Copy</FieldLabel>
              <ListSelect
                className="mt-1 w-full"
                value={section.copyMode === "perImage" ? "perImage" : "single"}
                onChange={(copyMode) => patch({ copyMode })}
                options={[
                  {
                    value: "single",
                    label: "One text for every image",
                  },
                  {
                    value: "perImage",
                    label: "Text changes with each image",
                  },
                ]}
              />
              <Hint>
                Single keeps the same title and body. Per image updates the
                copy as the stills change.
              </Hint>
            </label>
            <label className="block">
              <FieldLabel>
                {section.copyMode === "perImage"
                  ? "Default title"
                  : "Title"}
              </FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Leave empty to skip"
              />
              <Hint>
                {section.copyMode === "perImage"
                  ? "Used when an image has no title of its own."
                  : "Do not repeat the collection name — the hero already has it. “The season” and “Overview” are hidden on the live page."}
              </Hint>
            </label>
            <label className="block">
              <FieldLabel>
                {section.copyMode === "perImage" ? "Default body" : "Body"}
              </FieldLabel>
              <textarea
                className="field mt-1 min-h-[4.5rem]"
                value={String(section.body || "")}
                onChange={(e) => patch({ body: e.target.value })}
                placeholder="Campaign stills — paced looks across the drop."
              />
            </label>
          </InspectorGroup>
          <InspectorGroup title="Media">
            <Hint>
              Staggered still grid. Empty falls back to product images on the
              storefront.
            </Hint>
            {gallery.slice(0, OVERVIEW_MAX).map((url, i) => (
              <div key={`${url}-${i}`} className="space-y-2 rounded-[8px] border border-line p-2">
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
                {section.copyMode === "perImage" ? (
                  <>
                    <input
                      className="field"
                      placeholder="Title for this image"
                      value={String(
                        (Array.isArray(section.textSlides)
                          ? section.textSlides[i]?.heading
                          : "") || "",
                      )}
                      onChange={(e) => {
                        const slides = gallery.map((_, j) => ({
                          heading: String(
                            section.textSlides?.[j]?.heading || "",
                          ),
                          body: String(section.textSlides?.[j]?.body || ""),
                        }));
                        slides[i] = {
                          ...slides[i],
                          heading: e.target.value,
                        };
                        patch({ textSlides: slides });
                      }}
                    />
                    <textarea
                      className="field min-h-[3.5rem]"
                      placeholder="Body for this image"
                      value={String(
                        (Array.isArray(section.textSlides)
                          ? section.textSlides[i]?.body
                          : "") || "",
                      )}
                      onChange={(e) => {
                        const slides = gallery.map((_, j) => ({
                          heading: String(
                            section.textSlides?.[j]?.heading || "",
                          ),
                          body: String(section.textSlides?.[j]?.body || ""),
                        }));
                        slides[i] = { ...slides[i], body: e.target.value };
                        patch({ textSlides: slides });
                      }}
                    />
                  </>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    patch({
                      galleryUrls: gallery.filter((_, j) => j !== i),
                      textSlides: (
                        Array.isArray(section.textSlides)
                          ? section.textSlides
                          : []
                      ).filter((_, j) => j !== i),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
            {gallery.length < OVERVIEW_MAX ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => patch({ galleryUrls: [...gallery, ""] })}
              >
                Add image
              </Button>
            ) : null}
          </InspectorGroup>
        </>
      ) : null}

      {type === "stories" ? (
        <>
          <InspectorGroup title="Content">
            <label className="block">
              <FieldLabel>Optional heading</FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Leave empty"
              />
              <Hint>
                The magazine does not print “Looks”. Only a custom heading
                shows above the stills.
              </Hint>
            </label>
            <label className="block">
              <FieldLabel>Optional essay</FieldLabel>
              <textarea
                className="field mt-1 min-h-[5rem]"
                value={String(section.body || "")}
                onChange={(e) => patch({ body: e.target.value })}
              />
              <Hint>
                Leave empty so this band is stills only. Do not paste the hero
                copy here.
              </Hint>
            </label>
          </InspectorGroup>
          <InspectorGroup title="Media">
            <Hint>
              Portrait stills on a marquee. Tap opens the product. Empty uses
              collection members in order.
            </Hint>
            {cards.slice(0, LOOKS_MAX).map((card, i) => (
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
                  placeholder="Optional caption (not Look 01)"
                  value={String(card.title || "")}
                  onChange={(e) => {
                    const next = [...cards];
                    next[i] = { ...card, title: e.target.value };
                    patch({ cards: next });
                  }}
                />
                {members.length ? (
                  <OpensProductSelect
                    value={String(card.productId || "")}
                    members={members}
                    fallbackIndex={i}
                    onChange={(productId) => {
                      const next = [...cards];
                      next[i] = { ...card, productId };
                      patch({ cards: next });
                    }}
                  />
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    patch({ cards: cards.filter((_, j) => j !== i) })
                  }
                >
                  Remove look
                </Button>
              </div>
            ))}
            {cards.length < LOOKS_MAX ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  patch({
                    cards: [...cards, { imageUrl: "", title: "", productId: "" }],
                  })
                }
              >
                Add look
              </Button>
            ) : null}
          </InspectorGroup>
        </>
      ) : null}

      {type === "photoshoot" || type === "lookbook" ? (
        <>
          <InspectorGroup title="Content">
            <label className="block">
              <FieldLabel>Title</FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
          </InspectorGroup>
          <InspectorGroup title="Media">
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
          </InspectorGroup>
        </>
      ) : null}

      {type === "reels" ? (
        <>
          <InspectorGroup title="Content">
            <label className="block">
              <FieldLabel>Title</FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
          </InspectorGroup>
          <InspectorGroup title="Media">
            <Hint>
              Up to three vertical 9:16 reels. Image or video. Each can open a
              product. Empty slots are omitted on the storefront.
            </Hint>
            {Array.from({ length: FRAMES_MAX }, (_, i) => {
              const filled = Array.from({ length: FRAMES_MAX }, (_, j) => ({
                imageUrl: "",
                videoUrl: "",
                productId: "",
                ...(cards[j] || {}),
              }));
              const card = filled[i];
              return (
                <div key={i} className="space-y-2 rounded-[8px] border border-line p-2">
                  <S3ImageField
                    label={`Reel ${i + 1} still · 9:16`}
                    value={String(card.imageUrl || "")}
                    folder={mediaFolder}
                    cropRatio={[9, 16]}
                    onChange={(imageUrl) => {
                      const next = [...filled];
                      next[i] = { ...next[i], imageUrl };
                      patch({ cards: next });
                    }}
                  />
                  <S3VideoField
                    label={`Reel ${i + 1} video`}
                    folder={mediaFolder}
                    kind="mobile"
                    value={String(card.videoUrl || "")}
                    onChange={(videoUrl) => {
                      const next = [...filled];
                      next[i] = { ...next[i], videoUrl };
                      patch({ cards: next });
                    }}
                  />
                  {members.length ? (
                    <OpensProductSelect
                      value={String(card.productId || "")}
                      members={members}
                      fallbackIndex={i}
                      onChange={(productId) => {
                        const next = [...filled];
                        next[i] = {
                          ...next[i],
                          productId,
                        };
                        patch({ cards: next });
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </InspectorGroup>
        </>
      ) : null}

      {type === "other_collections" ||
      type === "craft_notes" ||
      key === "editions" ? (
        <InspectorGroup title="Content">
          <Hint>
            Other live editions fill this band automatically — name,
            description, and season. Hidden until another collection is live.
            Use the visibility toggle only if you want to hide it.
          </Hint>
        </InspectorGroup>
      ) : null}

      {type === "product_rail" || type === "cta_band" ? (
        <InspectorGroup title="Content">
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
                Array.isArray(section.productIds)
                  ? section.productIds.slice(0, SHOP_MAX)
                  : []
              }
              onChange={(productIds) =>
                patch({ productIds: productIds.slice(0, SHOP_MAX) })
              }
              label="Products"
              hint={`Up to ${SHOP_MAX} tiles. Empty uses remaining members.`}
            />
          ) : null}
        </InspectorGroup>
      ) : null}
    </div>
  );
}
