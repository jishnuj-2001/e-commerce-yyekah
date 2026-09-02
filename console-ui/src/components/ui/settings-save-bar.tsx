"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui-kit";

export function SettingsSaveBar({
  dirty,
  busy,
  onSave,
  hint,
  savedFlash,
}: {
  dirty: boolean;
  busy: boolean;
  onSave: () => void | Promise<void>;
  hint?: string;
  /** Briefly show "Saved" after successful save */
  savedFlash?: boolean;
}) {
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (!savedFlash) return;
    setShowSaved(true);
    const t = window.setTimeout(() => setShowSaved(false), 2000);
    return () => window.clearTimeout(t);
  }, [savedFlash]);

  return (
    <div className="sticky-save mt-4 flex flex-wrap items-center gap-3">
      {hint ? (
        <p className="mr-auto text-xs text-muted">{hint}</p>
      ) : (
        <p className="mr-auto text-xs text-muted">
          {dirty ? "Unsaved changes" : showSaved ? "Saved" : "All changes saved"}
        </p>
      )}
      <Button
        loading={busy}
        disabled={!dirty && !showSaved}
        variant={showSaved && !dirty ? "secondary" : "primary"}
        onClick={() => void onSave()}
      >
        {showSaved && !dirty && !busy ? "Saved ✓" : "Save"}
      </Button>
    </div>
  );
}
