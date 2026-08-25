"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/require-role";
import {
  ListPagination,
  ListSearch,
  ListSelect,
} from "@/components/list-controls";
import {
  Button,
  PageHeader,
  Panel,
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
  const [detail, setDetail] = useState<Awaited<
    ReturnType<typeof consoleApi.getCustomer>
  > | null>(null);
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

  async function open(email: string) {
    setSelected(email);
    setDetail(null);
    try {
      setDetail(await consoleApi.getCustomer(email));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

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
        eyebrow="CRM"
        title="Customers"
        description="From orders — search by email or phone."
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
      </div>

      <div className="console-split">
        <Panel flush>
          {loading ? (
            <TableSkeleton rows={8} />
          ) : (
            <table className="console-table">
              <thead>
                <tr>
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
                    onClick={() => open(r.email)}
                  >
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
                    <td colSpan={3} className="!py-8 text-center text-muted">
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
          {selected && detail && (
            <>
              <h2 className="text-sm font-semibold">{selected}</h2>
              <p className="mt-1 text-[11px] text-muted">
                {detail.orders.length} orders
              </p>
              <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto text-xs">
                {(
                  detail.orders as {
                    orderNumber: string;
                    status: string;
                    createdAt: string;
                    totalPaise: number;
                  }[]
                ).map((o) => (
                  <li
                    key={o.orderNumber}
                    className="flex justify-between gap-2"
                  >
                    <span>
                      {o.orderNumber} · {o.status}
                    </span>
                    <span>{formatINR(o.totalPaise / 100)}</span>
                  </li>
                ))}
              </ul>
              <h3 className="mt-4 text-xs font-medium text-muted">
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
              </ul>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Add note…"
                className="field field-textarea mt-3"
              />
              <Button size="sm" className="mt-2" loading={noteBusy} onClick={saveNote}>
                Save note
              </Button>
            </>
          )}
        </Panel>
      </div>
    </RequireRole>
  );
}
