"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  DataPanel,
  PageHeader,
  SoftBadge,
  StatTile,
} from "@/components/ui-kit";
import { consoleApi } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { useStoreSettings } from "../use-store-settings";

const METHOD_OPTIONS = ["UPI", "Cards", "Netbanking", "Wallets"] as const;

function parseMethods(raw: string) {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function SettingsPaymentsPage() {
  const { form, set, loading, pending, dirty, saveFields } = useStoreSettings();
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof consoleApi.getPaymentsStatus>
  > | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  useEffect(() => {
    consoleApi
      .getPaymentsStatus()
      .then(setStatus)
      .catch(() => setStatus(null))
      .finally(() => setStatusLoading(false));
  }, []);

  const selected = useMemo(() => parseMethods(form.paymentMethods), [form.paymentMethods]);

  function toggleMethod(name: string) {
    const next = selected.includes(name)
      ? selected.filter((m) => m !== name)
      : [...selected, name];
    set("paymentMethods", next.join(","));
  }

  if (loading || statusLoading) {
    return (
      <RequireRole permission="settings.store">
        <SectionLoader label="Loading payments…" />
      </RequireRole>
    );
  }

  const razorpayLabel = !status?.configured
    ? "Not configured"
    : status.paymentsDisabled
      ? "Disabled"
      : status.mode === "test"
        ? "Test"
        : "Live";
  const razorpayTone =
    !status?.configured || status.paymentsDisabled
      ? "warning"
      : status.mode === "test"
        ? "info"
        : "success";

  return (
    <RequireRole permission="settings.store">
      <PageHeader
        eyebrow="Settings"
        title="Payments"
        description="Razorpay connection and checkout method labels. Capture history is under Finance."
        actions={
          <Link href={ROUTES.financePayments}>
            <Button size="sm" variant="secondary">
              Payment book
            </Button>
          </Link>
        }
      />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Razorpay"
          value={razorpayLabel}
          tone={razorpayTone}
          hint={status?.maskedKeyId || status?.keyIdPrefix || "No key"}
        />
        <StatTile
          label="Webhook"
          value={status?.webhookSecretConfigured ? "Set" : "Missing"}
          tone={status?.webhookSecretConfigured ? "success" : "warning"}
        />
        <StatTile
          label="Methods"
          value={String(selected.length)}
          hint={selected.join(" · ") || "None"}
        />
        <StatTile
          label="Checkout"
          value={status?.paymentsDisabled ? "Mock" : "Gateway"}
        />
      </div>

      <DataPanel
        className="mt-4"
        title="Checkout methods"
        description="Labels shown on checkout — must match Razorpay capabilities."
        actions={
          <Button
            size="sm"
            loading={pending === "methods"}
            disabled={!dirty(["paymentMethods"]) || selected.length === 0}
            onClick={() =>
              void saveFields(
                ["paymentMethods"],
                "methods",
                "Payment methods saved",
              )
            }
          >
            Save methods
          </Button>
        }
      >
        <table className="console-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Shown at checkout</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {METHOD_OPTIONS.map((name) => {
              const on = selected.includes(name);
              return (
                <tr key={name}>
                  <td className="font-medium text-ink">{name}</td>
                  <td>
                    <SoftBadge tone={on ? "olive" : undefined}>
                      {on ? "On" : "Off"}
                    </SoftBadge>
                  </td>
                  <td className="text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleMethod(name)}
                    >
                      {on ? "Hide" : "Show"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataPanel>
    </RequireRole>
  );
}
