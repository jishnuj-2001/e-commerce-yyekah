export function MagazineSectionHeader({
  eyebrow,
  title,
  body,
  className = "",
}: {
  eyebrow?: string;
  title?: string;
  body?: string;
  className?: string;
}) {
  const eye = String(eyebrow || "").trim();
  const heading = String(title || "").trim();
  const lede = String(body || "").trim();
  const showHeading =
    Boolean(heading) && heading.toLowerCase() !== eye.toLowerCase();
  if (!eye && !heading && !lede) return null;

  return (
    <div className={className}>
      {eye ? (
        <p className="text-[10px] uppercase tracking-[0.32em] text-ink/40">
          {eye}
        </p>
      ) : null}
      {showHeading ? (
        <h2
          className={`${eye ? "mt-3" : ""} font-serif text-[clamp(1.75rem,4.5vw,3.25rem)] font-normal leading-[1.08] tracking-tight text-ink`}
        >
          {heading}
        </h2>
      ) : null}
      {lede ? (
        <p className="mt-4 max-w-md text-[14px] leading-[1.75] text-ink/60 sm:mt-5 sm:text-[15px]">
          {lede}
        </p>
      ) : null}
    </div>
  );
}
