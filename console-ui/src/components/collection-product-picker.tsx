"use client";

import { useEffect, useMemo, useState } from "react";
import { consoleApi, type ApiProduct } from "@/lib/api";
import { Thumb } from "@/components/thumb";
import { Button, FieldLabel } from "@/components/ui-kit";

type Row = {
  id: string;
  name: string;
  status?: string;
  imageUrl?: string | null;
};

/**
 * Ordered collection product list — feeds magazine carousels & featured pair.
 * Includes DRAFT products when searching (status omitted / all).
 */
export function CollectionProductPicker({
  productIds,
  onChange,
  members,
  mode = "catalog",
  label = "Products",
  hint,
}: {
  productIds: string[];
  onChange: (nextIds: string[]) => void;
  /** When provided with mode=members, pick only from these. */
  members?: Row[];
  mode?: "catalog" | "members";
  label?: string;
  hint?: string;
}) {
  const ids = productIds;

  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ApiProduct[]>([]);
  const [searching, setSearching] = useState(false);

  const memberMap = useMemo(() => {
    const m = new Map<string, Row>();
    for (const r of members || []) m.set(r.id, r);
    return m;
  }, [members]);

  useEffect(() => {
    if (mode === "members") {
      setRows(
        ids.map(
          (id) =>
            memberMap.get(id) || {
              id,
              name: "(not on collection)",
              status: "?",
            },
        ),
      );
      return;
    }
    let cancelled = false;
    if (!ids.length) {
      setRows([]);
      return;
    }
    void (async () => {
      const next: Row[] = [];
      for (const id of ids) {
        try {
          const p = await consoleApi.getProduct(id);
          if (cancelled) return;
          next.push({
            id: p.id,
            name: p.name,
            status: p.status,
            imageUrl: p.images[0]?.url ?? null,
          });
        } catch {
          next.push({ id, name: "(missing product)" });
        }
      }
      if (!cancelled) setRows(next);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join("|"), mode, members?.map((m) => m.id).join("|")]);

  useEffect(() => {
    if (mode === "members") return;
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      void consoleApi
        // Include drafts — omit status filter
        .listProducts({ q: term, pageSize: 12 })
        .then((page) => {
          if (cancelled) return;
          setHits(page.items || []);
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q, mode]);

  function write(next: string[]) {
    onChange(next);
  }

  function add(id: string) {
    if (ids.includes(id)) return;
    write([...ids, id]);
    setQ("");
    setHits([]);
  }

  function remove(id: string) {
    write(ids.filter((x) => x !== id));
  }

  function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[index], next[j]] = [next[j], next[index]];
    write(next);
  }

  const memberHits =
    mode === "members" && q.trim().length >= 1
      ? (members || []).filter(
          (m) =>
            m.name.toLowerCase().includes(q.trim().toLowerCase()) ||
            m.id.includes(q.trim()),
        )
      : mode === "members"
        ? (members || []).filter((m) => !ids.includes(m.id)).slice(0, 12)
        : [];

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-muted">
        {hint ||
          (mode === "members"
            ? "Ordered featured products for carousels (from collection members)."
            : "Products in this collection fill magazine carousels. Order is preserved (first = feature). Drafts included.")}
      </p>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </p>

      <ul className="divide-y divide-line overflow-hidden rounded-[8px] border border-line bg-surface-solid">
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-[12px] text-muted">
            {mode === "members"
              ? "No featured products — pick from members below."
              : "No products yet — search below to add from the catalog."}
          </li>
        ) : (
          rows.map((r, i) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Thumb src={r.imageUrl} alt="" className="!h-9 !w-7" />
                <div className="min-w-0">
                  <p className="font-medium text-ink">{r.name}</p>
                  <p className="font-mono text-[10px] text-muted">
                    {r.id}
                    {r.status ? ` · ${r.status}` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i >= rows.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => remove(r.id)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))
        )}
      </ul>

      <label className="block">
        <FieldLabel>
          {mode === "members" ? "Add from members" : "Add from catalog"}
        </FieldLabel>
        <input
          className="field mt-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            mode === "members"
              ? "Filter collection products"
              : "Search products by name (includes drafts)"
          }
        />
      </label>
      {searching ? (
        <p className="text-[11px] text-muted">Searching…</p>
      ) : null}
      {mode === "catalog" && hits.length > 0 ? (
        <ul className="max-h-48 overflow-y-auto rounded-[8px] border border-line bg-surface-solid">
          {hits.map((p) => {
            const taken = ids.includes(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={taken}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-40"
                  onClick={() => add(p.id)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Thumb
                      src={p.images[0]?.url}
                      alt=""
                      className="!h-8 !w-6"
                    />
                    <span className="min-w-0 truncate font-medium">
                      {p.name}
                      <span className="ml-1 text-[10px] text-muted">
                        {p.status}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-muted">
                    {taken ? "Added" : "Add"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {mode === "members" && memberHits.length > 0 ? (
        <ul className="max-h-48 overflow-y-auto rounded-[8px] border border-line bg-surface-solid">
          {memberHits.map((m) => {
            const taken = ids.includes(m.id);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  disabled={taken}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-40"
                  onClick={() => add(m.id)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Thumb src={m.imageUrl} alt="" className="!h-8 !w-6" />
                    <span className="min-w-0 truncate font-medium">
                      {m.name}
                      <span className="ml-1 text-[10px] text-muted">
                        {m.status}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-muted">
                    {taken ? "Added" : "Add"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
