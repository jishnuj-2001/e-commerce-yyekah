import type { ReactNode } from "react";

type SectionHeaderProps = {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  align?: "center" | "left";
  action?: ReactNode;
};

export default function SectionHeader({
  eyebrow,
  title,
  subtitle,
  align = "left",
  action,
}: SectionHeaderProps) {
  const centered = align === "center";

  return (
    <div
      className={`mb-8 md:mb-10 ${
        centered ? "text-center" : "flex flex-wrap items-end justify-between gap-4"
      }`}
    >
      <div className={centered ? "mx-auto max-w-2xl" : "min-w-0 flex-1"}>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h2 className={`section-title ${eyebrow ? "mt-2" : ""}`}>{title}</h2>
        {centered ? <div className="mx-auto mt-4 h-px w-16 bg-line" /> : null}
        {subtitle ? (
          <div
            className={`mt-3 text-sm leading-relaxed text-muted md:text-base ${
              centered ? "mx-auto max-w-lg" : "max-w-xl"
            }`}
          >
            {typeof subtitle === "string" ? <p>{subtitle}</p> : subtitle}
          </div>
        ) : null}
      </div>
      {action ? (
        <div className={centered ? "mt-6 flex justify-center" : "shrink-0"}>
          {action}
        </div>
      ) : null}
    </div>
  );
}
