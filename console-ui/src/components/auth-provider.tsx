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
  ensureFreshSession,
  establishCognitoSession,
  establishMockSession,
  loadSession,
  logoutConsoleSession,
  saveSession,
  profileFromMe,
} from "@/lib/auth";
import { isCognitoAuthMode } from "@/lib/auth-mode";

type CognitoLoginResult =
  | { ok: true }
  | { ok: false; needsNewPassword: true; session: string; email: string };

type AuthContextValue = {
  user: SessionUser | null;
  ready: boolean;
  authMode: "mock" | "cognito";
  loginMock: (role: StaffRole) => Promise<void>;
  loginCognito: (
    email: string,
    password: string,
    opts?: { newPassword?: string; session?: string },
  ) => Promise<CognitoLoginResult>;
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
      const session = await ensureFreshSession();
      if (!cancelled) {
        setUser(session ?? loadSession());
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
    const me = await establishMockSession(role);
    const next: SessionUser = {
      ...profileFromMe(me),
      name: NAMES[role],
    };
    saveSession(next);
    setUser(next);
  }, []);

  const loginCognito = useCallback(
    async (
      email: string,
      password: string,
      opts?: { newPassword?: string; session?: string },
    ): Promise<CognitoLoginResult> => {
      const { cognitoPasswordLogin } = await import("@/lib/cognito");
      const result = await cognitoPasswordLogin(email, password, opts);
      if (result.needsNewPassword) {
        return {
          ok: false,
          needsNewPassword: true,
          session: result.session,
          email: result.email,
        };
      }
      const me = await establishCognitoSession({
        idToken: result.idToken,
        refreshToken: result.refreshToken,
      });
      const next: SessionUser = {
        ...profileFromMe(me),
        name: result.name || profileFromMe(me).name,
        email: me.email || result.email,
      };
      saveSession(next);
      setUser(next);
      return { ok: true };
    },
    [],
  );

  const logout = useCallback(() => {
    void logoutConsoleSession();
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
