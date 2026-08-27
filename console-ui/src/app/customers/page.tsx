"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  FormSkeleton,
  PageHeader,
  Panel,
  PanelHeader,
  TableSkeleton,
} from "@/components/ui-kit";
import { useToast } from "@/components/toast";
import { consoleApi } from "@/lib/api";
import { formatINR, formatDate } from "@/lib/mock-data";

const PAGE_SIZE = 20;

type CustomerRow = {
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string;
};

type CustomerDetail = Awaited<ReturnType<typeof consoleApi.getCustomer>>;

export default function CustomersPage() {
  const toast = useToast();
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q), 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced, sort]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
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
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDebounced, sort, page]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetail(null);
    consoleApi
      .getCustomer(selected)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((e) => {
        if (!cancelled) toast.error((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const checkedList = useMemo(() => [...checked], [checked]);
  const allOnPageChecked =
    rows.length > 0 && rows.every((r) => checked.has(r.email));

  function toggleChecked(email: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  function togglePage() {
    setChecked((prev) => {
      const next = new Set(prev);
      if (allOnPageChecked) {
        for (const r of rows) next.delete(r.email);
      } else {
        for (const r of rows) next.add(r.email);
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

  const actionEmails = checkedList.length > 0 ? checkedList : selected ? [selected] : [];

  async function saveNote() {
    if (!selected || !note.trim()) return;
    setNoteBusy(true);
    try {
      await consoleApi.addCustomerNote(selected, note.trim());
      setNote("");
      setDetail(await consoleApi.getCustomer(selected));
      toast.success("Note saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setNoteBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS", "VIEWER"]}>
      <PageHeader
        eyebrow="Support"
        title="Customers"
        description="Select shoppers to copy emails, open tickets, or jump to orders. Notes stay on the profile."
      />

      <div className="console-toolbar">
        <div className="console-toolbar-actions">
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
        </div>
        {actionEmails.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void copyEmails(actionEmails)}
            >
              Copy {actionEmails.length} email{actionEmails.length === 1 ? "" : "s"}
            </Button>
            <a
              className="inline-flex"
              href={`mailto:?bcc=${encodeURIComponent(actionEmails.join(","))}`}
            >
              <Button size="sm" variant="ghost">
                Email
              </Button>
            </a>
            {actionEmails.length === 1 ? (
              <>
                <Link href={`/support?q=${encodeURIComponent(actionEmails[0])}`}>
                  <Button size="sm" variant="ghost">
                    Tickets
                  </Button>
                </Link>
                <Link href={`/orders?q=${encodeURIComponent(actionEmails[0])}`}>
                  <Button size="sm" variant="ghost">
                    Orders
                  </Button>
                </Link>
              </>
            ) : (
              <Link
                href={`/announcements?to=${encodeURIComponent(actionEmails.join(","))}`}
              >
                <Button size="sm" variant="ghost">
                  Announce
                </Button>
              </Link>
            )}
          </div>
        ) : null}
      </div>

      <div className="console-split">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={8} />
          ) : (
            <table className="console-table">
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
                  <th>Orders</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.email}
                    className={`cursor-pointer ${
                      selected === r.email ? "bg-cream-muted/40" : ""
                    }`}
                    onClick={() => setSelected(r.email)}
                  >
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleChecked(r.email);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked.has(r.email)}
                        onChange={() => toggleChecked(r.email)}
                        aria-label={`Select ${r.email}`}
                      />
                    </td>
                    <td>
                      <p className="font-medium">{r.name || r.email}</p>
                      <p className="text-[11px] text-muted">{r.email}</p>
                    </td>
                    <td>{r.orders}</td>
                    <td>{formatINR(r.spentPaise / 100)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="!py-8 text-center text-muted">
                      No customers yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
          <ListPagination
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </Panel>

        <Panel className="min-h-[22rem]">
          {!selected && (
            <p className="text-sm text-muted">Select a customer.</p>
          )}
          {selected && detailLoading && <FormSkeleton rows={6} />}
          {selected && !detailLoading && detail && (
            <>
              <PanelHeader
                title={detail.name || detail.email}
                description={`Checkout email · ${detail.email}`}
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyEmails([detail.email])}
                >
                  Copy email
                </Button>
                <a href={`mailto:${encodeURIComponent(detail.verifiedEmail || detail.email)}`}>
                  <Button size="sm" variant="ghost">
                    Email
                  </Button>
                </a>
                <Link href={`/support?q=${encodeURIComponent(detail.email)}`}>
                  <Button size="sm" variant="ghost">
                    Tickets
                  </Button>
                </Link>
                <Link href={`/orders?q=${encodeURIComponent(detail.email)}`}>
                  <Button size="sm" variant="ghost">
                    Orders
                  </Button>
                </Link>
              </div>
              <dl className="mt-3 space-y-2 text-sm">
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                    Verified email
                  </dt>
                  <dd className="mt-0.5">
                    {detail.verifiedEmail ? (
                      <span>{detail.verifiedEmail}</span>
                    ) : (
                      <span className="text-muted">Not on profile</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                    Verified phone
                  </dt>
                  <dd className="mt-0.5">
                    {detail.verifiedPhone ? (
                      <span>{detail.verifiedPhone}</span>
                    ) : (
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
                {detail.orderCount} orders · {formatINR(detail.spentPaise / 100)}{" "}
                spent
              </p>
              <h3 className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">
                Orders
              </h3>
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
                {detail.orders.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between gap-2 border border-line px-2 py-1.5"
                  >
                    <span>
                      {o.orderNumber} · {o.status.replace(/_/g, " ")}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-muted">
                        {formatINR(o.totalPaise / 100)}
                      </span>
                      <Link
                        href={`/orders/${o.id}`}
                        className="font-medium uppercase tracking-wide text-terracotta hover:underline"
                      >
                        Open →
                      </Link>
                    </span>
                  </li>
                ))}
                {detail.orders.length === 0 ? (
                  <li className="text-muted">No orders.</li>
                ) : null}
              </ul>
              <h3 className="mt-4 text-xs font-medium uppercase tracking-wide text-muted">
                Staff notes
              </h3>
              <ul className="mt-2 space-y-2 text-xs">
                {detail.notes.map((n) => (
                  <li
                    key={n.id}
                    className="border border-line bg-cream px-2.5 py-2"
                  >
                    <p>{n.note}</p>
                    <p className="mt-1 text-[10px] text-muted">
                      {formatDate(n.createdAt)}
                      {n.createdBy ? ` · ${n.createdBy}` : ""}
                    </p>
                  </li>
                ))}
                {detail.notes.length === 0 ? (
                  <li className="text-muted">No notes yet.</li>
                ) : null}
              </ul>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Add note…"
                className="field field-textarea mt-3"
              />
              <Button
                size="sm"
                className="mt-2"
                loading={noteBusy}
                onClick={() => void saveNote()}
              >
                Save note
              </Button>
            </>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}
