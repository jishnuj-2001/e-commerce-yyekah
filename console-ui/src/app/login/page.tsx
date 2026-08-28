"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { useNavLoading } from "@/components/navigation-loading";
import { Button, FieldLabel } from "@/components/ui-kit";
import { StaffRole } from "@/lib/auth";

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
      router.replace("/");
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
      router.replace("/");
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
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-terracotta/15 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl"
      />

      <form
        onSubmit={onSubmit}
        className="login-card relative z-[1] w-full max-w-[440px] p-8 sm:p-9"
      >
        <BrandLogo href={null} variant="modal" tone="ink" className="!h-10" />

        <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
          Staff console
        </p>
        <h1 className="mt-1.5 text-[1.65rem] font-semibold tracking-tight text-ink">
          {authMode === "cognito" ? "Welcome back" : "Continue as"}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Orders, catalog, and inventory — live against the same shop data.
        </p>

        {authMode === "cognito" ? (
          <div className="mt-7 space-y-4">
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
                    className="field"
                  />
                </label>
                <label className="block">
                  <FieldLabel>Password</FieldLabel>
                  <div className="relative">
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
                <p className="rounded-xl border border-line/80 bg-cream/40 px-3 py-2.5 text-xs leading-relaxed text-muted">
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
                    className="field"
                  />
                </label>
              </>
            )}
          </div>
        ) : (
          <div className="mt-6 grid gap-2">
            {ROLES.map((item) => (
              <label
                key={item.role}
                className={`interactive pressable flex cursor-pointer items-center justify-between rounded-2xl px-3.5 py-3 shadow-sm ${
                  role === item.role
                    ? "bg-[rgba(196,92,62,0.12)] shadow-[0_10px_28px_rgba(196,92,62,0.12)]"
                    : "bg-[rgba(148,163,184,0.12)] hover:bg-[rgba(148,163,184,0.18)]"
                }`}
              >
                <span>
                  <span className="block text-sm font-semibold text-ink">
                    {item.role}
                  </span>
                  <span className="text-[11px] text-muted">{item.blurb}</span>
                </span>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                    role === item.role
                      ? "border-terracotta bg-terracotta text-white"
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
            className="mt-4 rounded-xl border border-red-200/80 bg-red-50/90 px-3 py-2.5 text-xs text-red-700 shadow-sm backdrop-blur-sm"
          >
            {error}
          </p>
        ) : null}

        <Button type="submit" loading={busy} className="mt-7 w-full" size="lg">
          {authMode === "cognito"
            ? passwordChallenge
              ? "Set password & sign in"
              : "Sign in"
            : "Enter console"}
        </Button>
        <p className="mt-5 text-center text-[11px] text-muted">
          {authMode === "cognito" ? "Cognito auth" : "Dev · mock roles"}
          {" · "}
          {isProdEnv ? "Production" : "Development"}
        </p>
      </form>
    </div>
  );
}
