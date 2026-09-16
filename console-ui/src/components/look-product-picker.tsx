"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { consoleApi, type ApiProduct } from "@/lib/api";
import { Thumb } from "@/components/thumb";
import { Button, FieldLabel } from "@/components/ui-kit";

/**
 * Ordered “Complete the style” companions for PDP cross-sell.
 */
export function LookProductPicker({
  productIds,
  onChange,
  excludeProductId,
}: {
  productIds: string[];
  onChange: (next: string[]) => void;
  /** Current product — cannot add itself */
  excludeProductId?: string;
}) {
  const ids = useMemo(
    () => productIds.filter((id) => id && id !== excludeProductId),
    [productIds, excludeProductId],
  );

  const cacheRef = useRef<Map<string, { name: string; imageUrl?: string | null }>>(
    new Map(),
  );
  const [nameVersion, setNameVersion] = useState(0);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ApiProduct[]>([]);
  const [searching, setSearching] = useState(false);

  const rows = useMemo(
    () =>
      ids.map((id) => ({
        id,
        name: cacheRef.current.get(id)?.name ?? "…",
        imageUrl: cacheRef.current.get(id)?.imageUrl,
      })),
    [ids, nameVersion],
  );

  useEffect(() => {
    let cancelled = false;
    const missing = ids.filter((id) => !cacheRef.current.has(id));
    if (!missing.length) return;

    void (async () => {
      await Promise.all(
        missing.map(async (id) => {
          try {
            const p = await consoleApi.getProduct(id);
            if (!cancelled) {
              cacheRef.current.set(id, {
                name: p.name,
                imageUrl: p.images[0]?.url ?? null,
              });
            }
          } catch {
            if (!cancelled) {
              cacheRef.current.set(id, { name: "(missing product)" });
            }
          }
        }),
      );
      if (!cancelled) setNameVersion((n) => n + 1);
    })();

    return () => {
      cancelled = true;
    };
  }, [ids.join("|")]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      void consoleApi
        .listProducts({ q: term, pageSize: 12, status: "PUBLISHED" })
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
  }, [q]);

  function write(next: string[]) {
    onChange(next.filter((id) => id && id !== excludeProductId));
  }

  function add(p: ApiProduct) {
    if (p.id === excludeProductId || ids.includes(p.id)) return;
    cacheRef.current.set(p.id, {
      name: p.name,
      imageUrl: p.images[0]?.url ?? null,
    });
    setNameVersion((n) => n + 1);
    write([...ids, p.id]);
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

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-muted">
        Pieces shoppers see under{" "}
        <strong className="font-medium text-ink">Complete the style</strong> on the
        product page. Order is preserved — first item leads the row.
      </p>

      <ul className="divide-y divide-line overflow-hidden rounded-[8px] border border-line bg-surface-solid">
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-[12px] text-muted">
            No style companions yet — search below to link kurta, pants, stole, etc.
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
                  <p className="font-mono text-[10px] text-muted">{r.id}</p>
                </div>
              </div>
              <div className="flex items-center gap-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  aria-label="Move up"
                  onClick={() => move(i, -1)}
                >
                  ↑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={i >= rows.length - 1}
                  aria-label="Move down"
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
        <FieldLabel>Add from catalog</FieldLabel>
        <input
          className="field mt-1"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search published products by name"
        />
      </label>
      {searching ? (
        <p className="text-[11px] text-muted">Searching…</p>
      ) : null}
      {hits.length > 0 ? (
        <ul className="max-h-48 overflow-y-auto rounded-[8px] border border-line bg-surface-solid">
          {hits
            .filter((p) => p.id !== excludeProductId)
            .map((p) => {
              const taken = ids.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={taken}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--paper-deep)] disabled:opacity-40"
                    onClick={() => add(p)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Thumb
                        src={p.images[0]?.url}
                        alt=""
                        className="!h-8 !w-6"
                      />
                      <span className="min-w-0 truncate font-medium">
                        {p.name}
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
