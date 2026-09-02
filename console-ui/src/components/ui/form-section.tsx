import { FieldLabel } from "@/components/ui-kit";

export function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {description ? (
          <p className="mt-0.5 text-[12px] text-muted">{description}</p>
        ) : null}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function FormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <FieldLabel info={hint}>{label}</FieldLabel>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
