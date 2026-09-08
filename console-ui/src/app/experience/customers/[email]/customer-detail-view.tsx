"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { useAuth } from "@/components/auth-provider";
import {
  Button,
  FormSkeleton,
  PageHeader,
  Panel,
  PanelHeader,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { canPermission } from "@/lib/auth";
import { formatINR, formatDate } from "@/lib/mock-data";
import { gmailComposeUrl } from "@/lib/gmail";

type CustomerDetail = Awaited<ReturnType<typeof consoleApi.getCustomer>>;

export default function CustomerDetailView() {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const canWriteOrders = canPermission(user, "orders.write");
  const toast = useToast();
  const emailFromPath = pathname.split("/").filter(Boolean).pop() || "";
  const email = decodeURIComponent(
    emailFromPath && emailFromPath !== "_"
      ? emailFromPath
      : String(params.email || "").replace(/^_$/, ""),
  );
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    if (!email) return;
    setLoading(true);
    consoleApi
      .getCustomer(email)
      .then(setDetail)
      .catch((e) => toast.error((e as Error).message))
      .finally(() => setLoading(false));
  }, [email, toast]);

  async function saveNote() {
    if (!detail || !note.trim()) return;
    setNoteBusy(true);
    try {
      await consoleApi.addCustomerNote(detail.email, note.trim());
      const refreshed = await consoleApi.getCustomer(detail.email);
      setDetail(refreshed);
      setNote("");
      toast.success("Note added");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setNoteBusy(false);
    }
  }

  return (
    <RequireRole permission="customers">
      <PageHeader
        eyebrow="Experience"
        title={detail?.name || email}
        description={email}
        actions={
          <>
            {canWriteOrders && (detail?.email || email) ? (
              <Link
                href={`/orders/new?email=${encodeURIComponent(detail?.email ?? email)}`}
              >
                <Button size="sm">Create order</Button>
              </Link>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => router.push("/experience/customers")}
            >
              All customers
            </Button>
          </>
        }
      />

      {loading ? (
        <FormSkeleton rows={8} />
      ) : !detail ? (
        <Panel>
          <p className="text-sm text-muted">Customer not found.</p>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <Panel>
              <PanelHeader title="Profile" />
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                    Verified email
                  </dt>
                  <dd className="mt-0.5">
                    {detail.verifiedEmail || (
                      <span className="text-muted">Not on profile</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                    Verified phone
                  </dt>
                  <dd className="mt-0.5">
                    {detail.verifiedPhone || (
                      <span className="text-muted">Not on profile</span>
                    )}
                  </dd>
                </div>
                {detail.announceEmailOptIn != null ? (
                  <div>
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                      Announcements
                    </dt>
                    <dd className="mt-0.5">
                      {detail.verifiedEmail && detail.announceEmailOptIn
                        ? "Opted in"
                        : detail.announceEmailOptIn
                          ? "Wants mail — needs verified email"
                          : "Opted out"}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <p className="mt-3 text-xs text-muted">
                {detail.orderCount} orders · {formatINR(detail.spentPaise / 100)} spent
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {canWriteOrders ? (
                  <Link href={`/orders/new?email=${encodeURIComponent(detail.email)}`}>
                    <Button size="sm">Create order</Button>
                  </Link>
                ) : null}
                <a
                  href={gmailComposeUrl({
                    to: detail.verifiedEmail || detail.email,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="secondary">
                    Send email
                  </Button>
                </a>
                <Link href={`/experience/support?q=${encodeURIComponent(detail.email)}`}>
                  <Button size="sm" variant="ghost">
                    View in Support
                  </Button>
                </Link>
                <Link
                  href={`/experience/campaigns?to=${encodeURIComponent(detail.email)}`}
                >
                  <Button size="sm" variant="ghost">
                    Campaign
                  </Button>
                </Link>
              </div>
            </Panel>

            <Panel flush className="min-w-0">
              <div className="px-4 pt-4">
                <PanelHeader title="Order history" />
              </div>
              <div className="console-table-wrap overflow-x-auto">
              <table className="console-table min-w-[480px]">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link
                          href={`/orders/${o.id}`}
                          className="font-medium text-[var(--accent)] hover:underline"
                        >
                          {o.orderNumber}
                        </Link>
                      </td>
                      <td>{o.status.replace(/_/g, " ")}</td>
                      <td>{formatINR(o.totalPaise / 100)}</td>
                      <td>{formatDate(o.createdAt)}</td>
                    </tr>
                  ))}
                  {detail.orders.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="!py-6 text-center text-muted">
                        No orders yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              </div>
            </Panel>
          </div>

          <Panel>
            <PanelHeader title="Staff notes" />
            <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
              {detail.notes.map((n) => (
                <li key={n.id} className="border border-line px-2 py-1.5">
                  <p className="text-ink">{n.note}</p>
                  <p className="mt-1 text-muted">
                    {n.createdBy || "Staff"} · {formatDate(n.createdAt)}
                  </p>
                </li>
              ))}
              {detail.notes.length === 0 ? (
                <li className="text-muted">No notes yet.</li>
              ) : null}
            </ul>
            <textarea
              className="field mt-3 min-h-[4rem] w-full text-sm"
              placeholder="Add an internal note…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              size="sm"
              className="mt-2"
              loading={noteBusy}
              disabled={!note.trim()}
              onClick={() => void saveNote()}
            >
              Add note
            </Button>
          </Panel>
        </div>
      )}
    </RequireRole>
  );
}
