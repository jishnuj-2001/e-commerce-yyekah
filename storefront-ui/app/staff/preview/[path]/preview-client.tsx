"use client";

/**
 * Legacy /staff/preview/{token} — retired. Tokens are no longer accepted.
 */
export default function RetiredStaffPreviewPath() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 bg-paper px-4 text-center">
      <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
        Staff preview
      </p>
      <h1 className="font-serif text-2xl text-ink">Link retired</h1>
      <p className="max-w-md text-sm text-ink/55">
        Preview tokens are no longer valid. Open the collection from the admin
        console — preview requires a signed-in console staff account.
      </p>
    </div>
  );
}
