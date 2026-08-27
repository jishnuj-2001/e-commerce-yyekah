"use client";

import { useEffect, useState } from "react";
import { BusyContent } from "@/components/loader";
import { requestContactOtp, verifyContactOtp } from "@/lib/customer-api";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";
import { isValidEmail } from "@/lib/validation";

const OTP_LEN = 6;

type Props = {
  initialEmail?: string | null;
  onVerified?: (email: string) => void;
  /** Short context line under the heading */
  hint?: string;
};

export default function InlineEmailVerify({
  initialEmail = "",
  onVerified,
  hint = "Receipt and order updates are sent by email.",
}: Props) {
  const refresh = useAuthStore((s) => s.refresh);
  const user = useAuthStore((s) => s.user);
  const [email, setEmail] = useState(initialEmail || "");
  const [contactPending, setContactPending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(
    Array(OTP_LEN).fill(""),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  const emailDirty =
    email.trim().toLowerCase() !== (user?.email || "").toLowerCase();
  const showVerify =
    isValidEmail(email) && (!user?.emailVerified || emailDirty);

  async function sendOtp() {
    setError(null);
    if (!isValidEmail(email)) {
      setError("Enter a valid email address");
      toast("Enter a valid email address", "error");
      return;
    }
    setContactPending(true);
    try {
      const res = await requestContactOtp({ email: email.trim() });
      setOtpSent(true);
      setOtpDigits(Array(OTP_LEN).fill(""));
      setDevHint(
        res.delivery === "resend"
          ? res.devHint
            ? `${res.devHint} (also emailed via Resend)`
            : null
          : (res.devHint ?? null),
      );
      toast(
        res.delivery === "resend"
          ? `OTP emailed to ${res.destination}`
          : `OTP ready for ${res.destination}`,
        "success",
      );
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      toast(msg, "error");
    } finally {
      setContactPending(false);
    }
  }

  async function confirmOtp(code: string) {
    if (code.length !== OTP_LEN) return;
    setContactPending(true);
    setError(null);
    try {
      await verifyContactOtp({ email: email.trim(), code });
      await refresh();
      setOtpSent(false);
      setOtpDigits(Array(OTP_LEN).fill(""));
      setDevHint(null);
      toast("Email verified", "success");
      onVerified?.(email.trim());
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      toast(msg, "error");
      setOtpDigits(Array(OTP_LEN).fill(""));
    } finally {
      setContactPending(false);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <label className="block">
        <span className="field-label">Email</span>
        <input
          type="email"
          className="input-field"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(null);
            if (otpSent) {
              setOtpSent(false);
              setDevHint(null);
            }
          }}
          autoComplete="email"
          disabled={contactPending}
        />
      </label>
      {showVerify && !otpSent ? (
        <button
          type="button"
          className="btn-primary text-[11px] disabled:opacity-60"
          disabled={contactPending}
          onClick={() => void sendOtp()}
        >
          <BusyContent busy={contactPending} tone="light">
            Send verification code
          </BusyContent>
        </button>
      ) : null}
      {otpSent ? (
        <div className="border border-line bg-cream-muted/40 p-4">
          <p className="text-sm text-ink">
            Enter the code sent to{" "}
            <span className="font-medium">{email.trim()}</span>
          </p>
          {devHint ? (
            <p className="mt-2 text-xs text-ink/80">
              Dev: <strong>{devHint}</strong>
            </p>
          ) : null}
          <div
            className="mt-3 flex justify-between gap-2"
            role="group"
            aria-label="Verification code"
          >
            {otpDigits.map((d, i) => (
              <input
                key={i}
                className="h-11 w-10 border border-line bg-white text-center text-lg tabular-nums outline-none focus:border-terracotta sm:w-11"
                inputMode="numeric"
                maxLength={1}
                value={d}
                disabled={contactPending}
                onChange={(e) => {
                  const char = e.target.value.replace(/\D/g, "").slice(-1);
                  const next = [...otpDigits];
                  next[i] = char;
                  setOtpDigits(next);
                  const code = next.join("");
                  if (char && i < OTP_LEN - 1) {
                    const el = e.target.nextElementSibling as
                      | HTMLInputElement
                      | null;
                    el?.focus();
                  }
                  if (code.length === OTP_LEN && next.every(Boolean)) {
                    void confirmOtp(code);
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Backspace" &&
                    !otpDigits[i] &&
                    i > 0
                  ) {
                    const prev = (e.target as HTMLInputElement)
                      .previousElementSibling as HTMLInputElement | null;
                    prev?.focus();
                  }
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="mt-3 text-[11px] font-medium uppercase tracking-[0.14em] text-terracotta hover:underline disabled:opacity-60"
            disabled={contactPending}
            onClick={() => void sendOtp()}
          >
            Resend code
          </button>
        </div>
      ) : null}
      {error ? <p className="text-sm text-terracotta">{error}</p> : null}
    </div>
  );
}
