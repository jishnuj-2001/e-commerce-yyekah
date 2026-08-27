"use client";

import Image from "next/image";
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
import { loginIdentityError } from "@/lib/validation";
import { toast } from "@/components/toast-host";
import { IMAGES } from "@/lib/mock-data";
import Modal from "@/components/modal";
import PhoneField, {
  DEFAULT_PHONE_COUNTRY,
  composePhoneE164,
} from "@/components/phone-field";

const OTP_LEN = 6;

export default function LoginModal() {
  const { loginOpen, closeLogin, completeLogin } = useUiStore();
  const loginWithOtp = useAuthStore((s) => s.loginWithOtp);
  const [tab, setTab] = useState<"phone" | "email">("phone");
  const [step, setStep] = useState<"identify" | "otp">("identify");
  const [phoneDial, setPhoneDial] = useState(DEFAULT_PHONE_COUNTRY.dial);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(() =>
    Array(OTP_LEN).fill(""),
  );
  const [secs, setSecs] = useState(0);
  const [pending, setPending] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const verifyingRef = useRef(false);

  useEffect(() => {
    if (!loginOpen) {
      setStep("identify");
      setDigits(Array(OTP_LEN).fill(""));
      setError(null);
      setDevHint(null);
      setPhoneDial(DEFAULT_PHONE_COUNTRY.dial);
      verifyingRef.current = false;
      return;
    }
  }, [loginOpen]);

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
      if (verifyingRef.current || code.length !== OTP_LEN) return;
      verifyingRef.current = true;
      setPending(true);
      setError(null);
      try {
        const { isNewUser } = await loginWithOtp({
          ...(tab === "phone"
            ? { phone: composePhoneE164(phoneDial, phone) }
            : { email: email.trim() }),
          code,
        });
        completeLogin();
        toast(
          isNewUser ? "Welcome to YYEKAH" : "Welcome back",
          "success",
        );
      } catch (e) {
        setError((e as Error).message);
        setDigits(Array(OTP_LEN).fill(""));
        requestAnimationFrame(() => inputsRef.current[0]?.focus());
      } finally {
        setPending(false);
        verifyingRef.current = false;
      }
    },
    [tab, phone, phoneDial, email, loginWithOtp, completeLogin],
  );

  function applyDigits(next: string[]) {
    setDigits(next);
    const code = next.join("");
    if (code.length === OTP_LEN && next.every((d) => d !== "")) {
      void verify(code);
    }
  }

  function setDigitAt(index: number, value: string) {
    const char = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = char;
    applyDigits(next);
    if (char && index < OTP_LEN - 1) {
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
    if (e.key === "ArrowRight" && index < OTP_LEN - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, OTP_LEN);
    if (!pasted) return;
    const next = Array(OTP_LEN)
      .fill("")
      .map((_, i) => pasted[i] || "");
    applyDigits(next);
    const focusAt = Math.min(pasted.length, OTP_LEN - 1);
    inputsRef.current[focusAt]?.focus();
  }

  async function sendOtp() {
    const localError = loginIdentityError(tab, phone, email, phoneDial);
    if (localError) {
      setError(localError);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const payload =
        tab === "phone"
          ? { phone: composePhoneE164(phoneDial, phone) }
          : { email: email.trim() };
      const res = await requestOtp(payload);
      setDevHint(
        res.delivery === "resend"
          ? res.devHint
            ? `${res.devHint} (also emailed via Resend)`
            : null
          : res.devHint || null,
      );
      setDigits(Array(OTP_LEN).fill(""));
      setStep("otp");
      setSecs(60);
      toast(
        tab === "email"
          ? res.delivery === "resend"
            ? `OTP emailed to ${res.destination}`
            : `OTP ready (${res.delivery || "local"})`
          : "Code sent",
        "success",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  const identityValid = !loginIdentityError(tab, phone, email, phoneDial);

  return (
    <Modal
      open={loginOpen}
      onClose={closeLogin}
      variant="center"
      panelClassName="!max-w-3xl !max-h-[min(94dvh,720px)] grid w-full overflow-hidden bg-white md:grid-cols-2"
    >
      <div className="relative hidden min-h-[420px] md:block">
        <Image
          src={IMAGES.embroidery}
          alt=""
          fill
          className="object-cover"
          sizes="50vw"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/70 to-ink/30" />
        <div className="relative flex h-full flex-col justify-end p-10">
          <h2 className="font-serif text-4xl text-gold">Your YYEKAH account</h2>
          <p className="mt-4 font-serif text-sm leading-relaxed text-cream/80">
            Sign in with phone or email OTP — no password. At checkout you can
            use any email and delivery details for that order.
          </p>
        </div>
      </div>

      <div className="relative overflow-y-auto p-6 sm:p-8 md:p-10">
          <button
            onClick={closeLogin}
            className="absolute right-4 top-4 text-muted transition hover:text-ink"
            aria-label="Close"
          >
            ✕
          </button>
          <div className="flex justify-center">
            <BrandLogo href={null} variant="modal" />
          </div>
          <h3 className="mt-6 font-serif text-2xl">Welcome to YYEKAH</h3>
          <p className="mt-1 text-sm text-muted">
            {step === "identify"
              ? "Phone or email — we'll send a one-time code."
              : "Enter the 6-digit code"}
          </p>

          {step === "identify" && (
            <>
              <div
                className="mt-7 flex items-end gap-8"
                role="tablist"
                aria-label="Sign in method"
              >
                {(["phone", "email"] as const).map((t) => {
                  const selected = tab === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setTab(t);
                        setError(null);
                      }}
                      className={`group relative pb-2.5 text-[11px] uppercase tracking-[0.2em] transition ${
                        selected
                          ? "text-ink"
                          : "text-muted/80 hover:text-ink/70"
                      }`}
                    >
                      {t === "phone" ? "Phone" : "Email"}
                      <span
                        className={`absolute inset-x-0 bottom-0 h-px origin-left bg-terracotta transition duration-300 ${
                          selected
                            ? "scale-x-100 opacity-100"
                            : "scale-x-0 opacity-0 group-hover:scale-x-50 group-hover:opacity-40"
                        }`}
                        aria-hidden
                      />
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 space-y-3">
                {tab === "phone" ? (
                  <PhoneField
                    dial={phoneDial}
                    national={phone}
                    onDialChange={(d) => {
                      setPhoneDial(d);
                      setPhone("");
                      setError(null);
                    }}
                    onNationalChange={(n) => {
                      setPhone(n);
                      setError(null);
                    }}
                    className="border-cream-dark"
                  />
                ) : (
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
                )}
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
              <p className="mt-6 text-sm text-muted">
                Code sent to{" "}
                <span className="text-ink">
                  {tab === "phone"
                    ? composePhoneE164(phoneDial, phone)
                    : email}
                </span>
              </p>
              {devHint && (
                <p className="mt-2 rounded bg-cream-muted px-3 py-2 text-xs text-ink/80">
                  Dev: <strong>{devHint}</strong>
                </p>
              )}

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
                    className="h-12 w-10 border border-cream-dark bg-white text-center font-serif text-xl text-ink outline-none transition focus:border-terracotta disabled:opacity-60 sm:h-14 sm:w-11"
                  />
                ))}
              </div>

              <p className="mt-6 flex min-h-[2.5rem] items-center justify-center text-center text-[11px] text-muted">
                <BusyContent busy={pending} spinnerClassName="h-4 w-4">
                  Verifies automatically when all 6 digits are entered
                </BusyContent>
              </p>

              <button
                type="button"
                className="mt-5 w-full text-center text-xs text-terracotta disabled:text-muted"
                disabled={secs > 0 || pending}
                onClick={() => void sendOtp()}
              >
                {secs > 0
                  ? `Resend in 00:${String(secs).padStart(2, "0")}`
                  : "Resend OTP"}
              </button>
              <button
                type="button"
                className="mt-2 w-full text-center text-xs text-muted"
                disabled={pending}
                onClick={() => {
                  setStep("identify");
                  setDigits(Array(OTP_LEN).fill(""));
                }}
              >
                Change {tab}
              </button>
            </>
          )}

          {error && (
            <p className="mt-4 text-sm text-terracotta">{error}</p>
          )}
        </div>
    </Modal>
  );
}
