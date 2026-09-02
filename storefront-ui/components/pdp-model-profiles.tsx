"use client";

import Image from "next/image";
import { useState } from "react";
import Modal from "@/components/modal";
import type { Product } from "@/types";

type Model = NonNullable<Product["models"]>[number];

function customFieldEntries(
  model: Model,
): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  const profile = model.profileJson;
  if (profile && typeof profile === "object") {
    if (profile.chest) out.push({ label: "Chest", value: String(profile.chest) });
    if (profile.waist) out.push({ label: "Waist", value: String(profile.waist) });
    if (profile.hips) out.push({ label: "Hips", value: String(profile.hips) });
    if (profile.notes) out.push({ label: "Notes", value: String(profile.notes) });
    for (const [k, v] of Object.entries(profile)) {
      if (
        [
          "note",
          "wearingSize",
          "heightCm",
          "chest",
          "waist",
          "hips",
          "notes",
        ].includes(k)
      ) {
        continue;
      }
      if (v == null || v === "") continue;
      if (
        typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "boolean"
      ) {
        out.push({ label: k, value: String(v) });
      }
    }
  }
  const custom = model.customFieldsJson;
  if (custom && typeof custom === "object") {
    for (const [k, v] of Object.entries(custom)) {
      if (v == null || v === "") continue;
      if (
        typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "boolean"
      ) {
        out.push({ label: k, value: String(v) });
      }
    }
  }
  return out;
}

function ModelAvatar({
  model,
  size = 36,
}: {
  model: Model;
  size?: number;
}) {
  const src = model.imageUrl?.trim();
  if (src && !model.useGenericAvatar) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="h-full w-full object-cover"
      />
    );
  }
  const initial = (model.name?.trim()?.[0] || "M").toUpperCase();
  return (
    <span
      className="flex h-full w-full items-center justify-center bg-ink/[0.06] text-[11px] font-medium text-ink/55"
      aria-hidden
    >
      {initial}
    </span>
  );
}

function ModelDetailDrawer({
  model,
  open,
  onClose,
}: {
  model: Model | null;
  open: boolean;
  onClose: () => void;
}) {
  if (!model) return null;
  const fields = customFieldEntries(model);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="model-profile-title"
      panelClassName="bg-paper max-sm:h-[min(72dvh,100%)] sm:max-w-sm"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden border border-ink/10">
              <ModelAvatar model={model} size={56} />
            </div>
            <div className="min-w-0">
              <h2
                id="model-profile-title"
                className="font-serif text-xl tracking-tight text-ink"
              >
                {model.name}
              </h2>
              {model.fitNote || model.badgeLabel ? (
                <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-ink/45">
                  {model.fitNote || model.badgeLabel}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 text-2xl leading-none text-ink/40 transition hover:text-ink"
            aria-label="Close model profile"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-sm leading-relaxed text-ink/70">
          <dl className="space-y-3">
            {model.heightCm ? (
              <div>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                  Height
                </dt>
                <dd className="mt-1 text-ink">{model.heightCm} cm</dd>
              </div>
            ) : null}
            {model.wearingSize ? (
              <div>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                  Wearing
                </dt>
                <dd className="mt-1 text-ink">{model.wearingSize}</dd>
              </div>
            ) : null}
            {model.presentation ? (
              <div>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                  Presentation
                </dt>
                <dd className="mt-1 text-ink">{model.presentation}</dd>
              </div>
            ) : null}
            {fields.map((f) => (
              <div key={`${f.label}-${f.value}`}>
                <dt className="text-[10px] uppercase tracking-[0.16em] text-ink/40">
                  {f.label}
                </dt>
                <dd className="mt-1 text-ink">{f.value}</dd>
              </div>
            ))}
          </dl>
          {model.description?.trim() ? (
            <p className="mt-6 whitespace-pre-line text-ink/65">
              {model.description.trim()}
            </p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

export default function PdpModelProfiles({
  models,
}: {
  models: NonNullable<Product["models"]>;
}) {
  const [active, setActive] = useState<Model | null>(null);

  if (!models.length) return null;

  return (
    <>
      <div className="mt-5">
        <p className="text-[10px] uppercase tracking-[0.22em] text-ink/40">
          On model
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {models.map((m) => {
            const badge = m.fitNote?.trim() || m.badgeLabel?.trim() || null;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => setActive(m)}
                  className="flex max-w-full items-center gap-2 border border-ink/12 py-1.5 pl-1.5 pr-3 text-left transition hover:border-ink/30"
                >
                  <span className="relative h-8 w-8 shrink-0 overflow-hidden">
                    <ModelAvatar model={m} size={32} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-ink">
                      {m.name}
                    </span>
                    {badge ? (
                      <span className="mt-0.5 block truncate text-[10px] uppercase tracking-[0.12em] text-ink/45">
                        {badge}
                      </span>
                    ) : m.wearingSize ? (
                      <span className="mt-0.5 block truncate text-[10px] uppercase tracking-[0.12em] text-ink/45">
                        wears {m.wearingSize}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <ModelDetailDrawer
        model={active}
        open={Boolean(active)}
        onClose={() => setActive(null)}
      />
    </>
  );
}
