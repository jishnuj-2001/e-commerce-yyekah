"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import CollectionMagazine from "@/components/collection-magazine";
import type { PublicCollection } from "@/lib/collections-api";
import {
  fetchCollectionPreview,
  isStaffCognitoPreview,
  staffCognitoPasswordLogin,
  staffCognitoSession,
  staffMockLogin,
} from "@/lib/staff-preview-auth";

/**
 * Staff-gated magazine preview by collection id (draft when present).
 * Requires console staff session — email must exist in Console → Users.
 */
export default function StaffCollectionPreviewClient() {
  const pathname = usePathname();
  const segment = pathname.split("/").filter(Boolean).pop() || "";
  const resolvedId = segment === "_" ? "" : decodeURIComponent(segment);
  const [collection, setCollection] = useState<PublicCollection | null>(null);
  const [needAuth, setNeedAuth] = useState(false);
  const [authHint, setAuthHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const cognito = isStaffCognitoPreview();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await fetchCollectionPreview(resolvedId)) as PublicCollection;
      setCollection(data);
      setNeedAuth(false);
      setAuthHint(null);
    } catch (e) {
      const status = (e as { status?: number }).status;
      const msg = e instanceof Error ? e.message : "Failed";
      if (status === 401 || status === 403 || msg === "UNAUTHORIZED") {
        setNeedAuth(true);
        setCollection(null);
        setAuthHint(
          msg !== "UNAUTHORIZED"
            ? msg
            : "Sign in with a Console staff email (must already be in Users).",
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [resolvedId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (cognito) {
        const tokens = await staffCognitoPasswordLogin(email, password);
        await staffCognitoSession(tokens);
      } else {
        await staffMockLogin("OWNER");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !collection) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-paper text-sm text-ink/50">
        Loading preview…
      </div>
    );
  }

  if (needAuth) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-paper px-4">
        <form
          onSubmit={onLogin}
          className="w-full max-w-sm border border-ink/10 bg-white p-6 shadow-sm"
        >
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
            Staff preview
          </p>
          <h1 className="mt-2 font-serif text-2xl text-ink">Console login</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-ink/55">
            Same credentials as the admin console. Your email must already exist
            as an active staff user — this page is never public.
          </p>
          {authHint ? (
            <p className="mt-3 text-[12px] text-ink/50">{authHint}</p>
          ) : null}
          {cognito ? (
            <div className="mt-5 space-y-3">
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-ink/45">
                  Email
                </span>
                <input
                  className="w-full border border-ink/15 px-3 py-2 text-sm outline-none focus:border-ink"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(ev) => setEmail(ev.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] uppercase tracking-wide text-ink/45">
                  Password
                </span>
                <input
                  className="w-full border border-ink/15 px-3 py-2 text-sm outline-none focus:border-ink"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(ev) => setPassword(ev.target.value)}
                  required
                />
              </label>
            </div>
          ) : (
            <p className="mt-4 text-[12px] text-ink/50">
              Dev mock auth — continue as Owner to open this preview.
            </p>
          )}
          {error ? (
            <p className="mt-3 text-[12px] text-red-700">{error}</p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="mt-5 w-full border border-ink bg-ink px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.16em] text-white transition hover:bg-transparent hover:text-ink disabled:opacity-50"
          >
            {busy
              ? "Signing in…"
              : cognito
                ? "Sign in"
                : "Continue as Owner"}
          </button>
        </form>
      </div>
    );
  }

  if (error || !collection) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 bg-paper px-4 text-center">
        <p className="text-sm text-ink/60">{error || "Preview not found"}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="text-[11px] uppercase tracking-[0.16em] text-ink underline"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="bg-paper">
      <div className="sticky top-0 z-[60] border-b border-amber-900/20 bg-amber-50 px-4 py-2 text-center text-[11px] text-amber-950 sm:px-6">
        <span className="font-medium uppercase tracking-[0.14em]">
          Staff preview
        </span>
        <span className="mx-2 text-amber-900/40">·</span>
        <span>
          {collection.status} · {collection.title}
        </span>
        <span className="mx-2 text-amber-900/40">·</span>
        <span className="text-amber-900/70">
          Authenticated draft · not the public store link
        </span>
      </div>
      <CollectionMagazine collection={collection} previewMode />
    </div>
  );
}
