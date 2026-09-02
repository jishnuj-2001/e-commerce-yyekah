"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { useNavLoading } from "@/components/navigation-loading";
import { Button, FieldLabel } from "@/components/ui-kit";
import { StaffRole } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

const ROLES: { role: StaffRole; blurb: string }[] = [
  { role: "OWNER", blurb: "Full access" },
  { role: "ADMIN", blurb: "Catalog, marketing, ops — not finance" },
  { role: "OPS", blurb: "Orders, packing, inventory" },
  { role: "VIEWER", blurb: "Read-only" },
];

export default function LoginPage() {
  const { loginMock, loginCognito, user, authMode } = useAuth();
  const { start } = useNavLoading();
  const router = useRouter();
  const [role, setRole] = useState<StaffRole>("OWNER");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordChallenge, setPasswordChallenge] = useState<{
    session: string;
    email: string;
  } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isProdEnv = process.env.NODE_ENV === "production";

  useEffect(() => {
    if (user) {
      start("Opening console…");
      router.replace(ROUTES.home);
    }
  }, [user, router, start]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      start(
        passwordChallenge
          ? "Setting password…"
          : authMode === "cognito"
            ? "Signing in…"
            : "Entering console…",
      );
      if (authMode === "cognito") {
        const result = await loginCognito(
          passwordChallenge?.email ?? email,
          password,
          passwordChallenge
            ? { session: passwordChallenge.session, newPassword }
            : undefined,
        );
        if (!result.ok && result.needsNewPassword) {
          setPasswordChallenge({
            session: result.session,
            email: result.email,
          });
          setError(null);
          return;
        }
        setPasswordChallenge(null);
      } else {
        await loginMock(role);
      }
      router.replace(ROUTES.home);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Sign-in failed";
      const friendly =
        /NotAuthorizedException|Incorrect username or password/i.test(raw)
          ? "Email or password is incorrect."
          : /UserNotFoundException/i.test(raw)
            ? "No staff account for that email."
            : raw.replace(/^.*Exception:\s*/i, "");
      setError(friendly);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-shell-bg" aria-hidden />

      <form
        onSubmit={onSubmit}
        className="login-card relative z-[1] w-full max-w-[400px] rounded-[10px] border border-line bg-surface-solid p-7 shadow-[var(--glass-shadow)] sm:p-8"
      >
        <BrandLogo href={null} variant="sidebarMark" className="!gap-1.5 [&_span:last-child]:!text-muted" />

        <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
          Staff console
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
          {authMode === "cognito" ? "Welcome back" : "Continue as"}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Orders, catalog, and inventory — live against the same shop data.
        </p>

        {authMode === "cognito" ? (
          <div className="mt-6 space-y-3.5">
            {!passwordChallenge ? (
              <>
                <label className="block">
                  <FieldLabel info="Use your YYEKAH work email.">Work email</FieldLabel>
                  <input
                    type="email"
                    required
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yyekah.com"
                    className="field mt-1"
                  />
                </label>
                <label className="block">
                  <FieldLabel>Password</FieldLabel>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="field pr-16"
                    />
                    <button
                      type="button"
                      className="interactive absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted hover:text-ink"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>
              </>
            ) : (
              <>
                <p className="rounded-[8px] border border-line bg-paper-deep px-3 py-2.5 text-xs leading-relaxed text-muted">
                  Set a permanent password for{" "}
                  <span className="font-medium text-ink">{passwordChallenge.email}</span>
                  . Cognito created this account with a temporary password.
                </p>
                <label className="block">
                  <FieldLabel>New password</FieldLabel>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoFocus
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower, digit"
                    className="field mt-1"
                  />
                </label>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5 grid gap-1.5">
            {ROLES.map((item) => (
              <label
                key={item.role}
                className={`interactive flex cursor-pointer items-center justify-between rounded-[8px] px-3 py-2.5 ${
                  role === item.role
                    ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]/40"
                    : "bg-paper-deep hover:bg-paper-muted"
                }`}
              >
                <span>
                  <span className="block text-sm font-semibold text-ink">
                    {item.role}
                  </span>
                  <span className="text-[11px] text-muted">{item.blurb}</span>
                </span>
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                    role === item.role
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                      : "border-line bg-transparent"
                  }`}
                >
                  {role === item.role ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  ) : null}
                </span>
                <input
                  type="radio"
                  name="role"
                  className="sr-only"
                  checked={role === item.role}
                  onChange={() => setRole(item.role)}
                />
              </label>
            ))}
          </div>
        )}

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-[8px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2.5 text-xs text-[var(--danger)]"
          >
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={busy} className="mt-6 w-full" size="lg">
          {authMode === "cognito"
            ? passwordChallenge
              ? "Set password & sign in"
              : "Sign in"
            : "Enter console"}
        </Button>
        <p className="mt-4 text-center text-[11px] text-muted">
          {authMode === "cognito" ? "Cognito auth" : "Dev · mock roles"}
          {" · "}
          {isProdEnv ? "Production" : "Development"}
        </p>
      </form>
    </div>
  );
}
