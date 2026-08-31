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
import BrandLogo from "@/components/brand-logo";
import { BusyContent } from "@/components/loader";
import { requestOtp } from "@/lib/customer-api";
import {
  COGNITO_EMAIL_OTP_LEN,
  isStorefrontTestAuthMode,
  startCognitoEmailOtp,
  TEST_OTP_LEN,
  verifyCognitoEmailOtp,
} from "@/lib/cognito-customer";
import { loginIdentityError } from "@/lib/validation";
import { toast } from "@/components/toast-host";
import Modal from "@/components/modal";

function emptyDigits(len: number): string[] {
  return Array(len).fill("");
}

export default function LoginModal() {
  const { loginOpen, closeLogin, completeLogin } = useUiStore();
  const loginWithOtp = useAuthStore((s) => s.loginWithOtp);
  const loginWithCognito = useAuthStore((s) => s.loginWithCognito);
  const testAuthMode = isStorefrontTestAuthMode();
  const otpLen = testAuthMode ? TEST_OTP_LEN : COGNITO_EMAIL_OTP_LEN;
  const [step, setStep] = useState<"identify" | "otp">("identify");
  const [email, setEmail] = useState("");
  const [cognitoSession, setCognitoSession] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(() => emptyDigits(otpLen));
  const [cognitoCode, setCognitoCode] = useState("");
  const [secs, setSecs] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devHint, setDevHint] = useState<string | null>(null);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!loginOpen) {
      setStep("identify");
      setDigits(emptyDigits(otpLen));
      setCognitoCode("");
      setError(null);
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
    if (step === "otp" && testAuthMode) {
      requestAnimationFrame(() => inputsRef.current[0]?.focus());
    }
  }, [step, testAuthMode]);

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
            throw new Error("Session expired — request a new code");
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
        setError((e as Error).message);
        setDigits(emptyDigits(otpLen));
        setCognitoCode("");
        if (testAuthMode) {
          requestAnimationFrame(() => inputsRef.current[0]?.focus());
        }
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

  function onCognitoCodeChange(raw: string) {
    const code = raw.replace(/\D/g, "").slice(0, COGNITO_EMAIL_OTP_LEN);
    setCognitoCode(code);
    setError(null);
    if (code.length === COGNITO_EMAIL_OTP_LEN) {
      void verify(code);
    }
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
      if (testAuthMode) {
        const res = await requestOtp({ email: email.trim() });
        setDigits(emptyDigits(otpLen));
        setStep("otp");
        setSecs(60);
        setDevHint(res.testMode && res.devHint ? res.devHint : null);
        toast(`OTP emailed to ${res.destination}`, "success");
      } else {
        const { session } = await startCognitoEmailOtp(email.trim());
        setCognitoSession(session);
        setCognitoCode("");
        setStep("otp");
        setSecs(60);
        setDevHint(null);
        toast("Check your email for a sign-in code (check spam too)", "success");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  const identityValid = !loginIdentityError("email", "", email, "");

  return (
    <Modal
      open={loginOpen}
      onClose={closeLogin}
      variant="drawer"
      panelClassName="bg-white"
      labelledBy="login-drawer-title"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-4">
          <BrandLogo href={null} variant="modal" className="!h-7" />
          <button
            type="button"
            onClick={closeLogin}
            className="text-muted transition hover:text-ink"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-8 sm:px-8">
          <h3
            id="login-drawer-title"
            className="font-serif text-2xl text-ink sm:text-3xl"
          >
            Sign in
          </h3>
          <p className="mt-1.5 text-sm text-muted">
            {step === "identify"
              ? "Email a one-time code — no password."
              : testAuthMode
                ? "Enter the 6-digit code"
                : "Enter the 8-digit code from your email"}
          </p>

          {step === "identify" && (
            <>
              <div className="mt-8">
                <input
                  className="input-field"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  autoComplete="email"
                />
              </div>

              <button
                className="btn-primary mt-8 w-full disabled:opacity-70"
                disabled={pending || !identityValid}
                onClick={() => void sendOtp()}
              >
                <BusyContent busy={pending} tone="light">
                  Send OTP
                </BusyContent>
              </button>
            </>
          )}

          {step === "otp" && (
            <>
              <p className="mt-8 text-sm text-muted">
                Code sent to{" "}
                <span className="text-ink">{email}</span>
                {!testAuthMode ? (
                  <span className="mt-1 block text-xs">
                    Check spam if you don&apos;t see it in a minute.
                  </span>
                ) : null}
              </p>

              {devHint ? (
                <p className="mt-3 border border-line bg-paper-muted px-3 py-2 text-xs text-ink/80">
                  {devHint}
                </p>
              ) : null}

              {testAuthMode ? (
                <div
                  className="mt-6 flex justify-between gap-2"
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
                      className="h-12 w-10 border border-line bg-white text-center font-serif text-xl text-ink outline-none transition focus:border-ink disabled:opacity-60 sm:h-14 sm:w-11"
                    />
                  ))}
                </div>
              ) : (
                <input
                  className="input-field mt-6 text-center font-serif text-2xl tracking-[0.35em]"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="8-digit code"
                  maxLength={COGNITO_EMAIL_OTP_LEN}
                  value={cognitoCode}
                  disabled={pending}
                  onChange={(e) => onCognitoCodeChange(e.target.value)}
                  onPaste={(e) => {
                    e.preventDefault();
                    onCognitoCodeChange(e.clipboardData.getData("text"));
                  }}
                />
              )}

              <p className="mt-6 flex min-h-[2.5rem] items-center text-[11px] text-muted">
                <BusyContent busy={pending} spinnerClassName="h-4 w-4">
                  {testAuthMode
                    ? "Verifies automatically when all 6 digits are entered"
                    : "Paste the full code from your email — verifies automatically"}
                </BusyContent>
              </p>

              <button
                type="button"
                className="mt-5 w-full text-left text-xs text-ink/70 disabled:text-muted"
                disabled={secs > 0 || pending}
                onClick={() => void sendOtp()}
              >
                {secs > 0
                  ? `Resend in 00:${String(secs).padStart(2, "0")}`
                  : "Resend OTP"}
              </button>
              <button
                type="button"
                className="mt-2 w-full text-left text-xs text-muted"
                disabled={pending}
                onClick={() => {
                  setStep("identify");
                  setDigits(emptyDigits(otpLen));
                  setCognitoCode("");
                }}
              >
                Change email
              </button>
            </>
          )}

          {error && (
            <p className="mt-4 text-sm text-ink">{error}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
