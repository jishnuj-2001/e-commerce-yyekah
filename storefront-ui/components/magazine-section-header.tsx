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
  const label = String(eyebrow || title || "").trim();
  const lede = String(body || "").trim();
  if (!label && !lede) return null;

  return (
    <div className={`magazine-section-heading ${className}`.trim()}>
      {label ? <h2 className="magazine-section-kicker">{label}</h2> : null}
      {lede ? (
        <p className="mt-4 max-w-md text-[14px] leading-[1.75] text-ink/60 sm:mt-5 sm:text-[15px]">
          {lede}
        </p>
      ) : null}
    </div>
  );
}
