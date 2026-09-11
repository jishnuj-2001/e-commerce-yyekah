"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { useNavLoading } from "@/components/navigation-loading";
import { Button, FieldLabel } from "@/components/ui-kit";
import { StaffRole } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { useLiveProduction } from "@/lib/runtime-env";

const ROLES: { role: StaffRole; blurb: string }[] = [
  { role: "OWNER", blurb: "Full access" },
  { role: "ADMIN", blurb: "Administrator — full access except ownership" },
  { role: "OPS", blurb: "Orders, packing, inventory" },
  { role: "VIEWER", blurb: "Read-only" },
];

type CognitoView = "signin" | "forgot" | "reset";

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
  const [view, setView] = useState<CognitoView>("signin");
  const [resetCode, setResetCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isLiveProd = useLiveProduction();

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
    setInfo(null);
    try {
      if (authMode === "cognito" && view === "forgot") {
        const { cognitoForgotPassword } = await import("@/lib/cognito");
        start("Sending reset code…");
        await cognitoForgotPassword(email);
        setView("reset");
        setInfo("Check your email for a reset code.");
        return;
      }
      if (authMode === "cognito" && view === "reset") {
        const { cognitoConfirmForgotPassword } = await import("@/lib/cognito");
        start("Updating password…");
        await cognitoConfirmForgotPassword(email, resetCode, newPassword);
        setView("signin");
        setPassword("");
        setNewPassword("");
        setResetCode("");
        setPasswordChallenge(null);
        setInfo("Password updated. Sign in with your new password.");
        return;
      }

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
      const { cognitoUserMessage } = await import("@/lib/cognito");
      setError(cognitoUserMessage(err, "Sign-in failed"));
    } finally {
      setBusy(false);
    }
  }

  const heading =
    authMode !== "cognito"
      ? "Continue as"
      : view === "forgot"
        ? "Forgot password"
        : view === "reset"
          ? "Reset password"
          : passwordChallenge
            ? "Set password"
            : "Welcome back";

  const submitLabel =
    authMode !== "cognito"
      ? "Enter console"
      : view === "forgot"
        ? "Send reset code"
        : view === "reset"
          ? "Set new password"
          : passwordChallenge
            ? "Set password & sign in"
            : "Sign in";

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
          {heading}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          {view === "forgot"
            ? "We’ll email a code to reset your Cognito password."
            : view === "reset"
              ? `Enter the code sent to ${email || "your email"} and choose a new password.`
              : "Orders, catalog, and inventory — live against the same shop data."}
        </p>

        {authMode === "cognito" ? (
          <div className="mt-6 space-y-3.5">
            {view === "forgot" ? (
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
            ) : view === "reset" ? (
              <>
                <label className="block">
                  <FieldLabel>Reset code</FieldLabel>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    className="field mt-1"
                  />
                </label>
                <label className="block">
                  <FieldLabel>New password</FieldLabel>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 chars, upper, lower, digit"
                    className="field mt-1"
                  />
                </label>
              </>
            ) : !passwordChallenge ? (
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
        {info && !error ? (
          <p className="mt-4 rounded-[8px] border border-line bg-paper-deep px-3 py-2.5 text-xs text-ink">
            {info}
          </p>
        ) : null}

        <Button type="submit" loading={busy} className="mt-6 w-full" size="lg">
          {submitLabel}
        </Button>

        {authMode === "cognito" && !passwordChallenge ? (
          <p className="mt-3 text-center text-[12px]">
            {view === "signin" ? (
              <button
                type="button"
                className="interactive font-medium text-muted hover:text-ink"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setView("forgot");
                }}
              >
                Forgot password?
              </button>
            ) : (
              <button
                type="button"
                className="interactive font-medium text-muted hover:text-ink"
                onClick={() => {
                  setError(null);
                  setInfo(null);
                  setView("signin");
                  setResetCode("");
                  setNewPassword("");
                }}
              >
                Back to sign in
              </button>
            )}
          </p>
        ) : null}

        <p className="mt-4 text-center text-[11px] text-muted">
          {isLiveProd
            ? "Production"
            : authMode === "cognito"
              ? "Cognito auth"
              : "Dev · mock roles"}
        </p>
      </form>
    </div>
  );
}
