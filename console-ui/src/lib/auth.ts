import {

  cognitoRefreshTokens,

  isCognitoAuthMode,

  isJwtExpiredOrNearExpiry,

} from "@/lib/cognito";



export type StaffRole = "OWNER" | "ADMIN" | "OPS" | "VIEWER";



export type SessionUser = {

  sub: string;

  email: string;

  name: string;

  role: StaffRole;

  permissions?: string[];

  staffStatus?: string;

  /** Cognito ID token — send as Bearer when AUTH_MODE=cognito */

  idToken?: string;

  accessToken?: string;

  refreshToken?: string;

};



const STORAGE_KEY = "yyekah-console-session";

export const SESSION_UPDATED_EVENT = "yyekah-console-session-updated";



let refreshInFlight: Promise<SessionUser | null> | null = null;



function looksLikeSub(value: string): boolean {

  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value.trim());

}



export function loadSession(): SessionUser | null {

  if (typeof window === "undefined") return null;

  try {

    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return null;

    const user = JSON.parse(raw) as SessionUser;

    // Fix sessions that stored Cognito UUID as the display name

    if (user.name && looksLikeSub(user.name)) {

      user.name = user.email?.split("@")[0] || "Staff";

      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));

    }

    return user;

  } catch {

    return null;

  }

}



export function saveSession(user: SessionUser) {

  localStorage.setItem(STORAGE_KEY, JSON.stringify(user));

  if (typeof window !== "undefined") {

    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));

  }

}



export function clearSession() {

  localStorage.removeItem(STORAGE_KEY);

  if (typeof window !== "undefined") {

    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT));

  }

}



async function runCognitoRefresh(

  session: SessionUser,

): Promise<SessionUser | null> {

  if (!refreshInFlight) {

    refreshInFlight = (async () => {

      try {

        const tokens = await cognitoRefreshTokens(session.refreshToken!);

        const next: SessionUser = {

          ...session,

          sub: tokens.sub || session.sub,

          email: tokens.email || session.email,

          name: tokens.name || session.name,

          role: tokens.role || session.role,

          idToken: tokens.idToken,

          accessToken: tokens.accessToken,

          refreshToken: tokens.refreshToken,

        };

        saveSession(next);

        return next;

      } catch {

        clearSession();

        return null;

      } finally {

        refreshInFlight = null;

      }

    })();

  }

  return refreshInFlight;

}



/**

 * If Cognito id token is missing/expired and a refresh token exists,

 * silently refresh and persist. Shared promise so parallel calls only refresh once.

 */

export async function ensureFreshSession(): Promise<SessionUser | null> {

  const session = loadSession();

  if (!session) return null;

  if (!isCognitoAuthMode()) return session;

  if (!session.refreshToken) return session;

  if (session.idToken && !isJwtExpiredOrNearExpiry(session.idToken)) {

    return session;

  }

  return runCognitoRefresh(session);

}



/** Force refresh using stored refresh token (e.g. after API 401). */

export async function refreshConsoleSession(): Promise<SessionUser | null> {

  const session = loadSession();

  if (!session?.refreshToken || !isCognitoAuthMode()) return null;

  return runCognitoRefresh(session);

}



export function canAccess(

  role: StaffRole,

  allowed: StaffRole[] | "staff",

): boolean {

  if (allowed === "staff") return true;

  if (role === "OWNER" || role === "ADMIN") return true;

  return allowed.includes(role);

}

export function canPermission(
  user: { role: StaffRole; permissions?: string[] } | null | undefined,
  permission: string,
): boolean {
  if (!user) return false;
  if (user.role === "OWNER" || user.role === "ADMIN") return true;
  const granted = user.permissions ?? [];
  return granted.includes("*") || granted.includes(permission);
}



export function authHeaders(extra?: HeadersInit): HeadersInit {

  const session = loadSession();

  const headers: Record<string, string> = {};

  if (session?.idToken) {

    headers.Authorization = `Bearer ${session.idToken}`;

  } else if (session?.role) {

    headers["X-Mock-Role"] = session.role;

  }

  return { ...headers, ...extra };

}



export async function fetchAdminMe(opts?: {

  role?: StaffRole;

  idToken?: string;

}) {

  const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

  const headers: Record<string, string> = {};

  if (opts?.idToken) {

    headers.Authorization = `Bearer ${opts.idToken}`;

  } else if (opts?.role) {

    headers["X-Mock-Role"] = opts.role;

  }

  try {

    const res = await fetch(`${base}/admin/me`, { headers });

    if (!res.ok) throw new Error(`admin/me failed: ${res.status}`);

    return res.json() as Promise<{

      sub: string;

      email?: string;

      role: StaffRole;

      groups: string[];

      permissions?: string[];

      staffStatus?: string;

    }>;

  } catch {

    if (opts?.idToken) throw new Error("Could not reach API /admin/me");

    const role = opts?.role || "VIEWER";

    return {

      sub: "local-mock",

      email: `${role.toLowerCase()}@yyekah.local`,

      role,

      groups: [role],

    };

  }

}


