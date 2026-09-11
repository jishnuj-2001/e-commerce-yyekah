"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { useUiStore } from "@/store/ui";
import { useAuthStore } from "@/store/auth";
import { BusyContent, Spinner } from "@/components/loader";
import { peekOtpQuota, recordOtpEmailSent, requestOtp } from "@/lib/customer-api";
import {
  COGNITO_EMAIL_OTP_LEN,
  isStorefrontTestAuthMode,
  startCognitoEmailOtp,
  TEST_OTP_LEN,
  verifyCognitoEmailOtp,
} from "@/lib/cognito-customer";
import { loginIdentityError } from "@/lib/validation";
import {
  friendlySignInError,
  quotaBlockedMessage,
  type OtpEmailQuota,
} from "@/lib/signin-messages";
import { toast } from "@/components/toast-host";
import Modal from "@/components/modal";

function emptyDigits(len: number): string[] {
  return Array(len).fill("");
}

const OTP_DIGIT_CLASS = "otp-digit-glass";

export default function LoginModal() {
  const { loginOpen, loginNotice, closeLogin, completeLogin } = useUiStore();
  const loginWithOtp = useAuthStore((s) => s.loginWithOtp);
  const loginWithCognito = useAuthStore((s) => s.loginWithCognito);
  const testAuthMode = isStorefrontTestAuthMode();
  const otpLen = testAuthMode ? TEST_OTP_LEN : COGNITO_EMAIL_OTP_LEN;
  const [step, setStep] = useState<"identify" | "otp">("identify");
  const [email, setEmail] = useState("");
  const [cognitoSession, setCognitoSession] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(() => emptyDigits(otpLen));
  const [secs, setSecs] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<OtpEmailQuota | null>(null);
  const [devHint, setDevHint] = useState<string | null>(null);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!loginOpen) {
      setStep("identify");
      setDigits(emptyDigits(otpLen));
      setError(null);
      setQuota(null);
      setDevHint(null);
      setCognitoSession(null);
      verifyingRef.current = false;
      return;
    }
  }, [loginOpen, otpLen]);

  useEffect(() => {
    if (secs <= 0) return;
    const t = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [secs]);

  useEffect(() => {
    if (step === "otp") {
      requestAnimationFrame(() => inputsRef.current[0]?.focus());
    }
  }, [step]);

  const verify = useCallback(
    async (code: string) => {
      if (verifyingRef.current || code.length !== otpLen) return;
      verifyingRef.current = true;
      setPending(true);
      setError(null);
      try {
        let isNewUser = false;
        if (testAuthMode) {
          const result = await loginWithOtp({
            email: email.trim(),
            code,
          });
          isNewUser = result.isNewUser;
        } else {
          if (!cognitoSession) {
            throw new Error("This code has expired. Request a new one.");
          }
          const tokens = await verifyCognitoEmailOtp(
            email.trim(),
            code,
            cognitoSession,
          );
          const result = await loginWithCognito({
            idToken: tokens.idToken,
            refreshToken: tokens.refreshToken,
          });
          isNewUser = result.isNewUser;
        }
        completeLogin();
        toast(
          isNewUser ? "Welcome to YYEKAH" : "Welcome back",
          "success",
        );
      } catch (e) {
        setError(friendlySignInError(e));
        setDigits(emptyDigits(otpLen));
        setCognitoSession(null);
        if (!quota || quota.remaining > 0) setSecs(0);
        requestAnimationFrame(() => inputsRef.current[0]?.focus());
      } finally {
        setPending(false);
        verifyingRef.current = false;
      }
    },
    [
      email,
      cognitoSession,
      loginWithCognito,
      loginWithOtp,
      completeLogin,
      testAuthMode,
      otpLen,
      quota,
    ],
  );

  function applyDigits(next: string[]) {
    setDigits(next);
    const code = next.join("");
    if (code.length === otpLen && next.every((d) => d !== "")) {
      void verify(code);
    }
  }

  function setDigitAt(index: number, value: string) {
    const char = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = char;
    applyDigits(next);
    if (char && index < otpLen - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        setDigits(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        setDigits(next);
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }
    if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
    if (e.key === "ArrowRight" && index < otpLen - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, otpLen);
    if (!pasted) return;
    const next = emptyDigits(otpLen).map((_, i) => pasted[i] || "");
    applyDigits(next);
    const focusAt = Math.min(pasted.length, otpLen - 1);
    inputsRef.current[focusAt]?.focus();
  }

  async function sendOtp() {
    const localError = loginIdentityError("email", "", email, "");
    if (localError) {
      setError(localError);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const address = email.trim();
      const before = await peekOtpQuota(address);
      setQuota(before);
      if (!before.allowed) {
        const blocked = quotaBlockedMessage(before);
        setError(blocked);
        toast(blocked, "error");
        return;
      }

      let nextQuota = before;
      if (testAuthMode) {
        const res = await requestOtp({ email: address });
        setDigits(emptyDigits(otpLen));
        setStep("otp");
        setDevHint(res.testMode && res.devHint ? res.devHint : null);
        if (res.quota) {
          nextQuota = res.quota;
          setQuota(res.quota);
        }
        toast(`We've emailed a code to ${res.destination}`, "success");
      } else {
        const { session } = await startCognitoEmailOtp(address);
        setCognitoSession(session);
        setDigits(emptyDigits(otpLen));
        setStep("otp");
        setDevHint(null);
        try {
          nextQuota = await recordOtpEmailSent(address);
          setQuota(nextQuota);
        } catch {
          nextQuota = await peekOtpQuota(address).catch(() => before);
          setQuota(nextQuota);
        }
        toast("Check your email for a sign-in code", "success");
      }

      const remaining = nextQuota.remaining;
      setSecs(remaining > 0 ? 60 : 0);
      if (remaining <= 0 && nextQuota.message) {
        setError(null);
      }
    } catch (e) {
      const msg = friendlySignInError(e);
      setError(msg);
      toast(msg, "error");
    } finally {
      setPending(false);
    }
  }

  const stepHint =
    step === "identify"
      ? "One-time code · no password"
      : testAuthMode
        ? "6-digit verification"
        : "6-digit verification";

  return (
    <Modal
      open={loginOpen}
      onClose={closeLogin}
      variant="drawer"
      panelClassName="max-sm:h-[min(88dvh,100%)]"
      labelledBy="login-drawer-title"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
          <div className="min-w-0">
            <h2
              id="login-drawer-title"
              className="font-serif text-2xl tracking-tight text-ink"
            >
              {loginNotice === "session" ? "Sign in again" : "Sign in"}
            </h2>
            {loginNotice === "session" ? (
              <p className="mt-2 text-sm leading-relaxed text-ink/55">
                Your session ended. Sign in to continue.
              </p>
            ) : loginNotice === "account" ? (
              <p className="mt-2 text-sm leading-relaxed text-ink/55">
                Sign in to view your account.
              </p>
            ) : null}
            <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-ink/40">
              {stepHint}
            </p>
          </div>
          <button
            type="button"
            onClick={closeLogin}
            className="shrink-0 text-ink/40 transition hover:text-ink"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6">
          {step === "identify" && (
            <div className="space-y-6">
              <label className="block">
                <span className="field-label">Email</span>
                <input
                  className="input-field"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                    setQuota(null);
                  }}
                  autoComplete="email"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-identify-error" : undefined}
                  disabled={pending}
                />
              </label>
              {error ? (
                <p id="login-identify-error" className="field-alert" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="modal-footer-primary">
                <button
                  type="button"
                  className="btn-modal-primary"
                  disabled={pending}
                  onClick={() => void sendOtp()}
                >
                  <BusyContent busy={pending} tone="light" variant="spinner">
                    Send OTP
                  </BusyContent>
                </button>
              </div>
            </div>
          )}

          {step === "otp" && (
            <div className="space-y-5">
              <p className="text-sm leading-relaxed text-ink/50">
                Code sent to{" "}
                <span className="text-ink">{email}</span>
                {!testAuthMode ? (
                  <span className="mt-1 block text-xs text-muted">
                    Check spam if you don&apos;t see it in a minute.
                  </span>
                ) : null}
              </p>

              {devHint ? (
                <p className="border border-line bg-paper-muted/40 px-3 py-2.5 text-xs text-ink/80">
                  {devHint}
                </p>
              ) : null}

              <div
                className="flex justify-center gap-2"
                role="group"
                aria-label="One-time password"
              >
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      inputsRef.current[i] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    maxLength={1}
                    value={d}
                    disabled={pending}
                    aria-label={`Digit ${i + 1}`}
                    onChange={(e) => setDigitAt(i, e.target.value)}
                    onKeyDown={(e) => onKeyDown(i, e)}
                    onPaste={onPaste}
                    onFocus={(e) => e.target.select()}
                    className={OTP_DIGIT_CLASS}
                  />
                ))}
              </div>

              <div className="flex min-h-[2rem] items-center justify-center py-1">
                {pending ? (
                  <Spinner className="h-4 w-4" tone="dark" />
                ) : (
                  <p className="text-center text-[11px] text-muted">
                    Verifies automatically when all {otpLen} digits are entered
                  </p>
                )}
              </div>

              {error ? (
                <p id="login-otp-error" className="field-alert" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="flex flex-col gap-3 pt-1">
                {quota && quota.remaining <= 0 ? (
                  <p className="text-center text-sm leading-relaxed text-ink/55">
                    {quotaBlockedMessage(quota)}
                  </p>
                ) : (
                  <button
                    type="button"
                    className="cta-link-muted disabled:opacity-50"
                    disabled={secs > 0 || pending}
                    onClick={() => void sendOtp()}
                  >
                    {secs > 0
                      ? `Resend in 00:${String(secs).padStart(2, "0")}`
                      : "Resend code"}
                  </button>
                )}
                {quota && quota.remaining > 0 && quota.hint ? (
                  <p className="text-center text-[11px] text-muted">
                    {quota.hint}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="cta-link-muted disabled:opacity-50"
                  disabled={pending}
                  onClick={() => {
                    setStep("identify");
                    setDigits(emptyDigits(otpLen));
                    setError(null);
                    setQuota(null);
                    setCognitoSession(null);
                  }}
                >
                  Change email
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
