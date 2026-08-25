"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  StaffRole,
  SessionUser,
  SESSION_UPDATED_EVENT,
  clearSession,
  ensureFreshSession,
  loadSession,
  saveSession,
  fetchAdminMe,
} from "@/lib/auth";
import { cognitoPasswordLogin, isCognitoAuthMode } from "@/lib/cognito";

type AuthContextValue = {
  user: SessionUser | null;
  ready: boolean;
  authMode: "mock" | "cognito";
  loginMock: (role: StaffRole) => Promise<void>;
  loginCognito: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const NAMES: Record<StaffRole, string> = {
  OWNER: "Founder",
  ADMIN: "Studio Admin",
  OPS: "Packing Desk",
  VIEWER: "Observer",
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const authMode: "mock" | "cognito" = isCognitoAuthMode()
    ? "cognito"
    : "mock";

  useLayoutEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureFreshSession();
      if (!cancelled) {
        setUser(loadSession());
        setReady(true);
      }
    })();

    const onSessionUpdated = () => setUser(loadSession());
    window.addEventListener(SESSION_UPDATED_EVENT, onSessionUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_UPDATED_EVENT, onSessionUpdated);
    };
  }, []);

  const loginMock = useCallback(async (role: StaffRole) => {
    const me = await fetchAdminMe({ role });
    const next: SessionUser = {
      sub: me.sub || "local-mock",
      email: me.email || `${role.toLowerCase()}@yyekah.local`,
      name: NAMES[role],
      role: me.role || role,
      permissions: me.permissions,
      staffStatus: me.staffStatus,
    };
    saveSession(next);
    setUser(next);
  }, []);

  const loginCognito = useCallback(async (email: string, password: string) => {
    const tokens = await cognitoPasswordLogin(email, password);
    const me = await fetchAdminMe({ idToken: tokens.idToken });
    const next: SessionUser = {
      sub: me.sub || tokens.sub,
      email: me.email || tokens.email,
      name: tokens.name,
      role: me.role || tokens.role,
      permissions: me.permissions,
      staffStatus: me.staffStatus,
      idToken: tokens.idToken,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
    saveSession(next);
    setUser(next);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      ready,
      authMode,
      loginMock,
      loginCognito,
      logout,
    }),
    [user, ready, authMode, loginMock, loginCognito, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
