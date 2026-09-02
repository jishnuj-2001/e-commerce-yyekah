"use client";

/** Dense filter / toolbar row for list pages */
export function FilterBar({
  children,
  actions,
}: {
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line bg-surface-solid px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
