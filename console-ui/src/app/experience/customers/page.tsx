"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SoftBadge,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatINR } from "@/lib/mock-data";
import {
  customerHasEmail,
  customerMetaLine,
  customerPrimaryLabel,
  customerProfileKey,
} from "@/lib/customer-display";
import { gmailComposeUrl } from "@/lib/gmail";

const PAGE_SIZE = 20;

type CustomerRow = {
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string | null;
  userId: string | null;
  registered: boolean;
  emailVerified: boolean;
  announceEmailOptIn: boolean | null;
  source: "account" | "order_only" | "both";
};

export default function CustomersPage() {
  const router = useRouter();
  const toast = useToast();
  const { ready } = useAuth();
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced, sort]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    consoleApi
      .listCustomers({
        q: qDebounced || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
      })
      .then((res) => {
        if (cancelled) return;
        setRows(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = (e as Error).message || "Could not load customers";
          setLoadError(msg);
          setRows([]);
          toast.error(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, qDebounced, sort, page]);

  const checkedList = useMemo(() => [...checked], [checked]);
  const allOnPageChecked =
    rows.length > 0 &&
    rows.every((r) => checked.has(customerProfileKey(r)));
  const actionEmails = useMemo(
    () => checkedList.filter((k) => customerHasEmail(k)),
    [checkedList],
  );

  function toggleChecked(key: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function togglePage() {
    setChecked((prev) => {
      const next = new Set(prev);
      if (allOnPageChecked) {
        for (const r of rows) next.delete(customerProfileKey(r));
      } else {
        for (const r of rows) next.add(customerProfileKey(r));
      }
      return next;
    });
  }

  async function copyEmails(emails: string[]) {
    if (emails.length === 0) return;
    try {
      await navigator.clipboard.writeText(emails.join(", "));
      toast.success(
        emails.length === 1 ? "Email copied" : `${emails.length} emails copied`,
      );
    } catch {
      toast.error("Could not copy");
    }
  }

  return (
    <RequireRole permission="customers">
      <PageHeader
        eyebrow="Experience"
        title="Customers"
        description="Storefront accounts (email login) and order history."
      />

      <Panel flush className="overflow-hidden">
        <div className="sticky top-0 z-[1] border-b border-line bg-[var(--paper-deep)]/95 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Search email, phone, name…"
            />
            <ListSelect
              label="Sort"
              value={sort}
              onChange={setSort}
              options={[
                { value: "recent", label: "Recent" },
                { value: "spent", label: "Spent" },
                { value: "orders", label: "Orders" },
              ]}
            />
            {actionEmails.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyEmails(actionEmails)}
                >
                  Copy {actionEmails.length} email
                  {actionEmails.length === 1 ? "" : "s"}
                </Button>
                <a
                  className="inline-flex"
                  href={gmailComposeUrl({ bcc: actionEmails })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="ghost">
                    Email
                  </Button>
                </a>
                {actionEmails.length === 1 ? (
                  <>
                    <Link
                      href={`/experience/support?q=${encodeURIComponent(actionEmails[0])}`}
                    >
                      <Button size="sm" variant="ghost">
                        Tickets
                      </Button>
                    </Link>
                    <Link
                      href={`/orders?q=${encodeURIComponent(actionEmails[0])}`}
                    >
                      <Button size="sm" variant="ghost">
                        Orders
                      </Button>
                    </Link>
                  </>
                ) : (
                  <Link
                    href={`/experience/campaigns?to=${encodeURIComponent(actionEmails.join(","))}`}
                  >
                    <Button size="sm" variant="ghost">
                      Announce
                    </Button>
                  </Link>
                )}
              </div>
            ) : null}
          </div>
        </div>

          {loading ? (
            <TableSkeleton rows={8} />
          ) : loadError ? (
            <EmptyState
              title="Could not load customers"
              description={loadError}
              action={
                <Button size="sm" variant="secondary" onClick={() => setPage(1)}>
                  Retry
                </Button>
              }
            />
          ) : (
            <div className="console-table-wrap overflow-x-auto">
            <table className="console-table min-w-[720px]">
              <thead>
                <tr>
                  <th className="w-8">
                    <input
                      type="checkbox"
                      checked={allOnPageChecked}
                      onChange={togglePage}
                      aria-label="Select page"
                    />
                  </th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Orders</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const profileKey = customerProfileKey(r);
                  return (
                  <tr
                    key={profileKey}
                    className="cursor-pointer hover:bg-cream-muted/30"
                    onClick={() =>
                      router.push(
                        `/experience/customers/${encodeURIComponent(profileKey)}`,
                      )
                    }
                  >
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleChecked(profileKey);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked.has(profileKey)}
                        onChange={() => toggleChecked(profileKey)}
                        aria-label={`Select ${customerPrimaryLabel(r)}`}
                      />
                    </td>
                    <td>
                      <p className="font-medium">{customerPrimaryLabel(r)}</p>
                      <p className="text-[11px] text-muted">
                        {customerMetaLine(r)}
                      </p>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {r.registered || r.emailVerified ? (
                          <SoftBadge tone="olive">Registered</SoftBadge>
                        ) : r.email && customerHasEmail(r.email) && !r.registered ? (
                          <SoftBadge tone="gold">Unverified</SoftBadge>
                        ) : r.source === "order_only" ? (
                          <SoftBadge tone="gold">Guest</SoftBadge>
                        ) : null}
                        {r.announceEmailOptIn ? (
                          <SoftBadge tone="terracotta">Opt-in</SoftBadge>
                        ) : null}
                      </div>
                    </td>
                    <td>{r.orders}</td>
                    <td>{formatINR(r.spentPaise / 100)}</td>
                  </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="!py-8 text-center text-muted">
                      No customers match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          )}
          <ListPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
      </Panel>
    </RequireRole>
  );
}
