"use client";

import { useState } from "react";
import { updateMe } from "@/lib/customer-api";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";

/** Profile name shown on reviews/questions — not the delivery recipient. */
export function DisplayNameField({
  value,
  onChange,
  id = "display-name",
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
}) {
  return (
    <label className="block" htmlFor={id}>
      <span className="field-label">Your name (shown on the store)</span>
      <input
        id={id}
        className="input-field mt-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="nickname"
        placeholder="First name"
      />
      <span className="mt-1.5 block text-[11px] leading-relaxed text-ink/45">
        Not the name on a delivery address.
      </span>
    </label>
  );
}

export async function saveDisplayName(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) {
    toast("Add a name to show on the store", "error");
    return null;
  }
  const user = await updateMe({ name: trimmed });
  await useAuthStore.getState().refresh();
  return user.name?.trim() || trimmed;
}
