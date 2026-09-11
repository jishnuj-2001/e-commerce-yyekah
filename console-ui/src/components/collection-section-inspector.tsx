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
        options={[
          {
            value: "",
            label: fallback
              ? `Default · ${fallback.name}`
              : "Default · collection member",
          },
          ...members.map((m) => ({ value: m.id, label: m.name })),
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
              <FieldLabel>Title</FieldLabel>
              <input
                className="field mt-1"
                value={String(section.title || "")}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Leave empty to skip"
              />
              <Hint>
                Do not repeat the collection name — the hero already has it.
                “The season” and “Overview” are hidden on the live page.
              </Hint>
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
          </InspectorGroup>
          <InspectorGroup title="Media">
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
            {cards.slice(0, 8).map((card, i) => (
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
            {cards.length < 8 ? (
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
              Full-bleed collage, edge to edge like the hero: landscape 16:9,
              two portrait 9:16 flush beside each other, landscape 16:9. No
              gaps. Empty uses members 1–4 in order.
            </Hint>
            {[0, 1, 2, 3].map((i) => {
              const filled = Array.from({ length: 4 }, (_, j) => ({
                imageUrl: "",
                videoUrl: "",
                productId: "",
                ...(cards[j] || {}),
              }));
              const card = filled[i];
              const landscape = i === 0 || i === 3;
              const slot =
                i === 0
                  ? "Top · 16:9"
                  : i === 1
                    ? "Middle left · 9:16"
                    : i === 2
                      ? "Middle right · 9:16"
                      : "Bottom · 16:9";
              return (
                <div key={i} className="space-y-2 rounded-[8px] border border-line p-2">
                  <S3ImageField
                    label={`${slot} poster`}
                    value={String(card.imageUrl || "")}
                    folder={mediaFolder}
                    cropRatio={landscape ? [16, 9] : [9, 16]}
                    onChange={(imageUrl) => {
                      const next = [...filled];
                      next[i] = { ...next[i], imageUrl };
                      patch({ cards: next });
                    }}
                  />
                  <S3VideoField
                    label={`${slot} video`}
                    folder={mediaFolder}
                    kind={landscape ? "desktop" : "mobile"}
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

      {type === "craft_notes" ? (
        <>
          <InspectorGroup title="Content">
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
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
              Text carousel
            </p>
            <Hint>
              Sits beside the cards. Max {CRAFT_HEADING_MAX} / {CRAFT_BODY_MAX}{" "}
              chars.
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
          </InspectorGroup>
          <InspectorGroup title="Media">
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
          </InspectorGroup>
        </>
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
                Array.isArray(section.productIds) ? section.productIds : []
              }
              onChange={(productIds) => patch({ productIds })}
              label="Products"
              hint="Empty uses remaining members, excluding Looks."
            />
          ) : null}
        </InspectorGroup>
      ) : null}
    </div>
  );
}
