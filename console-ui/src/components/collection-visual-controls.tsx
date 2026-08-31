"use client";

type Choice<T extends string> = {
  value: T;
  label: string;
  hint?: string;
};

/** Compact visual option chips (replaces plain dropdowns for layout). */
export function VisualChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
}: {
  label: string;
  value: string;
  options: Choice<T>[];
  onChange: (v: T) => void;
  columns?: 2 | 3 | 4 | 5;
}) {
  const col =
    columns === 2
      ? "grid-cols-2"
      : columns === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : columns === 5
          ? "grid-cols-3 sm:grid-cols-5"
          : "grid-cols-3";

  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <div className={`grid gap-1.5 ${col}`}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`rounded-md border px-2 py-2 text-left transition ${
                active
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink hover:border-ink/40"
              }`}
            >
              <span className="block text-[11px] font-medium leading-tight">
                {opt.label}
              </span>
              {opt.hint ? (
                <span
                  className={`mt-0.5 block text-[10px] leading-tight ${
                    active ? "text-white/70" : "text-muted"
                  }`}
                >
                  {opt.hint}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Aspect ratio picker with mini frames. */
export function AspectVisualPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const opts: { value: string; label: string; box: string }[] = [
    { value: "full", label: "Full", box: "h-8 w-full" },
    { value: "21/9", label: "21:9", box: "h-4 w-full" },
    { value: "16/9", label: "16:9", box: "aspect-video w-full" },
    { value: "4/5", label: "4:5", box: "aspect-[4/5] w-7" },
    { value: "3/4", label: "3:4", box: "aspect-[3/4] w-7" },
    { value: "1/1", label: "1:1", box: "aspect-square w-7" },
    { value: "auto", label: "Auto", box: "h-5 w-8" },
  ];

  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        Aspect
      </p>
      <div className="flex flex-wrap gap-1.5">
        {opts.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex h-[4.25rem] w-[3.75rem] flex-col items-center justify-end gap-1 rounded-md border px-1 pb-1.5 pt-2 transition ${
                active
                  ? "border-ink bg-ink/5"
                  : "border-line bg-white hover:border-ink/35"
              }`}
            >
              <div
                className={`rounded-[2px] border ${
                  active ? "border-ink bg-ink/20" : "border-ink/25 bg-ink/10"
                } ${opt.box}`}
              />
              <span className="text-[10px] font-medium text-ink">{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Orientation picker with layout glyphs. */
export function OrientationVisualPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const opts: { value: string; label: string; glyph: string }[] = [
    { value: "overlay", label: "Overlay", glyph: "▣" },
    { value: "image-left", label: "Image L", glyph: "◧" },
    { value: "image-right", label: "Image R", glyph: "◨" },
    { value: "stack", label: "Stack", glyph: "☰" },
  ];
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        Orientation
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        {opts.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`rounded-md border px-1 py-2 text-center transition ${
                active
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white hover:border-ink/40"
              }`}
            >
              <span className="block text-lg leading-none">{opt.glyph}</span>
              <span className="mt-1 block text-[10px] font-medium">
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
