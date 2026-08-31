"use client";

import Link from "next/link";
import { RequireRole } from "@/components/require-role";
import { PageHeader, Panel, PanelHeader } from "@/components/ui-kit";

const PLAYBOOKS = [
  {
    title: "Payment captured, order stuck",
    steps: [
      "Open Orders → find by Razorpay payment id or order number.",
      "If unpaid status but money taken: Finance → reconcile / confirm payment.",
      "If paid but not fulfilling: start pick-pack or cancel + refund via Finance.",
    ],
  },
  {
    title: "Stock gone mid-pick",
    steps: [
      "Use Fail pack on the fulfillment desk with a clear reason.",
      "Auto-created refund ticket → Finance approves refund.",
      "Do not force-ship empty lines.",
    ],
  },
  {
    title: "Delhivery AWB / pickup fail",
    steps: [
      "Retry waybill from order detail after fixing warehouse/address.",
      "If courier outage: Settings → Shipping → pause AWB (awbPaused).",
      "Enter tracking manually only when carrier confirms.",
    ],
  },
  {
    title: "Email / OTP outage",
    steps: [
      "Providers → pause outbound marketing if SES is degraded.",
      "Cognito OTP may still work independently — verify Auth path.",
      "Show storefront announcement from Settings → General.",
    ],
  },
  {
    title: "Store emergency",
    steps: [
      "Settings → General → maintenance mode (blocks storefront browsing).",
      "Or checkoutPaused only (browsing OK, pay blocked).",
      "Resume when payments and stock are healthy.",
    ],
  },
] as const;

export default function PlaybooksPage() {
  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]}>
      <PageHeader
        title="Failure playbooks"
        description="Staff actions when money, stock, or shipping fails — no deploy required."
      />
      <div className="mb-4 text-sm text-muted">
        Kill-switches live in{" "}
        <Link href="/settings/general" className="underline">
          Settings → General
        </Link>{" "}
        and{" "}
        <Link href="/providers" className="underline">
          Providers
        </Link>
        .
      </div>
      <div className="space-y-4">
        {PLAYBOOKS.map((p) => (
          <Panel key={p.title}>
            <PanelHeader title={p.title} />
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink/85">
              {p.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </Panel>
        ))}
      </div>
    </RequireRole>
  );
}
