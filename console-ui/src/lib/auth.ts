import { isCognitoAuthMode } from "@/lib/auth-mode";
import type { StaffRole } from "@/lib/staff-types";

export type { StaffRole } from "@/lib/staff-types";

export type SessionUser = {
  sub: string;
  email: string;
  name: string;
  role: StaffRole;
  permissions?: string[];
  staffStatus?: string;
  consoleRole?: { id: string; name: string } | null;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
const PROFILE_KEY = "yyekah-console-profile";
const LEGACY_STORAGE_KEY = "yyekah-console-session";

export const SESSION_UPDATED_EVENT = "yyekah-console-session-updated";

export const API_CREDENTIALS = { credentials: "include" as RequestCredentials };

let refreshInFlight: Promise<boolean> | null = null;

function looksLikeSub(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value.trim());
}

export function profileFromMe(me: {
  sub: string;
  email?: string;
  name?: string | null;
  role: StaffRole;
  permissions?: string[];
  staffStatus?: string;
  consoleRole?: { id: string; name: string } | null;
}): SessionUser {
  const email = me.email || `${me.role.toLowerCase()}@yyekah.local`;
  const rawName = me.name?.trim();
  const name =
    rawName && !looksLikeSub(rawName)
      ? rawName
      : email.split("@")[0] || "Staff";
  return {
    sub: me.sub,
    email,
    name,
    role: me.role,
    permissions: me.permissions,
    staffStatus: me.staffStatus,
    consoleRole: me.consoleRole ?? null,
  };
}

function migrateLegacyStorage() {
  if (typeof window === "undefined") return;
  const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as SessionUser & {
      idToken?: string;
      accessToken?: string;
      refreshToken?: string;
    };
    const profile: SessionUser = {
      sub: parsed.sub,
      email: parsed.email,
      name:
        parsed.name && !looksLikeSub(parsed.name)
          ? parsed.name
          : parsed.email?.split("@")[0] || "Staff",
      role: parsed.role,
      permissions: parsed.permissions,
      staffStatus: parsed.staffStatus,
      consoleRole: parsed.consoleRole ?? null,
    };
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* ignore */
  }
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function loadSession(): SessionUser | null {
  if (typeof window === "undefined") return null;
  migrateLegacyStorage();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as SessionUser;
    if (user.name && looksLikeSub(user.name)) {
      user.name = user.email?.split("@")[0] || "Staff";
      localStorage.setItem(PROFILE_KEY, JSON.stringify(user));
    }
    return user;
  } catch {
    return null;
  }
}

export function saveSession(user: SessionUser) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(user));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
  }
}

export function clearSession() {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));
  }
}

export async function logoutConsoleSession() {
  await fetch(`${API_URL}/admin/auth/logout`, {
    method: "POST",
    ...API_CREDENTIALS,
  }).catch(() => {});
  clearSession();
}

export async function establishMockSession(role: StaffRole) {
  const res = await fetch(`${API_URL}/admin/auth/mock-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...API_CREDENTIALS,
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new Error(`Mock login failed (${res.status})`);
  }
  return fetchAdminMe();
}

export async function establishCognitoSession(input: {
  idToken: string;
  refreshToken?: string | null;
}) {
  const res = await fetch(`${API_URL}/admin/auth/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...API_CREDENTIALS,
    body: JSON.stringify({
      idToken: input.idToken,
      refreshToken: input.refreshToken,
    }),
  });
  if (!res.ok) {
    let detail = `Could not start console session (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      const msg = body?.message;
      if (typeof msg === "string" && msg.trim()) detail = msg;
      else if (Array.isArray(msg) && msg[0]) detail = String(msg[0]);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return fetchAdminMe();
}

class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

async function refreshConsoleCookies(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_URL}/admin/auth/refresh`, {
          method: "POST",
          ...API_CREDENTIALS,
        });
        if (res.ok) return true;
        if (res.status === 429) return false;
        await logoutConsoleSession();
        return false;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function hydrateFromMe(): Promise<SessionUser> {
  const me = await fetchAdminMe();
  const user = profileFromMe(me);
  saveSession(user);
  return user;
}

/** Hydrate profile from cookie session; refresh cookies only on 401. */
export async function ensureFreshSession(): Promise<SessionUser | null> {
  migrateLegacyStorage();
  try {
    return await hydrateFromMe();
  } catch (err) {
    if (err instanceof HttpStatusError && err.status === 429) {
      return loadSession();
    }
    // Unregistered / suspended staff — clear local session.
    if (err instanceof HttpStatusError && err.status === 403) {
      clearSession();
      return null;
    }
    if (!(err instanceof HttpStatusError) || err.status !== 401) {
      return loadSession();
    }
    const ok = await refreshConsoleCookies();
    if (!ok) return loadSession();
    try {
      return await hydrateFromMe();
    } catch {
      return loadSession();
    }
  }
}

export async function refreshConsoleSession(): Promise<SessionUser | null> {
  const ok = await refreshConsoleCookies();
  if (!ok) return null;
  try {
    return await hydrateFromMe();
  } catch {
    return loadSession();
  }
}

export function canAccess(
  role: StaffRole,
  allowed?: StaffRole[] | "staff",
): boolean {
  if (!allowed || allowed === "staff") return true;
  if (role === "OWNER") return true;
  return allowed.includes(role);
}

export function canPermission(
  user: { role: StaffRole; permissions?: string[] } | null | undefined,
  permission: string,
): boolean {
  if (!user) return false;
  if (user.role === "OWNER") return true;
  const granted = user.permissions ?? [];
  return granted.includes("*") || granted.includes(permission);
}

export function displayStaffRole(
  user: {
    role: StaffRole;
    consoleRole?: { name: string } | null;
  } | null | undefined,
): string {
  if (!user) return "Staff";
  if (user.role === "OWNER") return "Owner";
  return user.consoleRole?.name || "Staff";
}

export function canSeeSettings(
  user: { role: StaffRole; permissions?: string[] } | null | undefined,
): boolean {
  return canPermission(user, "settings.store") || canPermission(user, "iam");
}

export function authHeaders(extra?: HeadersInit): HeadersInit {
  return { ...extra };
}

export async function fetchAdminMe(opts?: { role?: StaffRole }) {
  const headers: Record<string, string> = {};
  if (opts?.role && !isCognitoAuthMode()) {
    headers["X-Mock-Role"] = opts.role;
  }

  const res = await fetch(`${API_URL}/admin/me`, {
    ...API_CREDENTIALS,
    headers,
  });

  if (!res.ok) {
    if (opts?.role) {
      return {
        sub: "local-mock",
        email: `${opts.role.toLowerCase()}@yyekah.local`,
        role: opts.role,
        groups: [opts.role],
      };
    }
    throw new HttpStatusError(res.status);
  }

  return res.json() as Promise<{
    sub: string;
    email?: string;
    name?: string | null;
    role: StaffRole;
    groups: string[];
    permissions?: string[];
    staffStatus?: string;
    consoleRole?: { id: string; name: string } | null;
  }>;
}
