/** Shopper sign-in overlay copy — never surface Cognito/Brevo exception names. */

export type OtpEmailQuota = {
  allowed: boolean;
  enforced: boolean;
  maxHour: number;
  maxDay: number;
  usedHour: number;
  usedDay: number;
  remainingHour: number;
  remainingDay: number;
  remaining: number;
  limit: "hour" | "day" | null;
  retryAfterSec: number | null;
  message: string | null;
  hint: string | null;
};

const FALLBACK = "Something went wrong. Please try again.";

function errorParts(err: unknown): { name: string; message: string; code: string } {
  if (!err || typeof err !== "object") {
    return { name: "", message: String(err || ""), code: "" };
  }
  const e = err as {
    name?: string;
    message?: string;
    code?: string;
    __type?: string;
    cause?: { name?: string; message?: string };
  };
  return {
    name: `${e.name || ""} ${e.__type || ""}`.toLowerCase(),
    message: String(e.message || e.cause?.message || "").trim(),
    code: String(e.code || ""),
  };
}

export function quotaBlockedMessage(quota: OtpEmailQuota): string {
  return (
    quota.message ||
    (quota.limit === "day"
      ? `You've reached today's limit of ${quota.maxDay} sign-in codes for this email. Please try again tomorrow.`
      : `You've reached the limit of ${quota.maxHour} sign-in codes this hour for this email. Please try again later.`)
  );
}

export function friendlySignInError(err: unknown): string {
  const { name, message, code } = errorParts(err);
  const msg = message.toLowerCase();

  if (
    code === "OTP_HOUR_LIMIT" ||
    code === "OTP_DAY_LIMIT" ||
    msg.includes("reached the limit") ||
    msg.includes("today's limit") ||
    msg.includes("otp_quota")
  ) {
    return message || quotaBlockedMessage({
      allowed: false,
      enforced: true,
      maxHour: 3,
      maxDay: 10,
      usedHour: 0,
      usedDay: 0,
      remainingHour: 0,
      remainingDay: 0,
      remaining: 0,
      limit: code === "OTP_DAY_LIMIT" ? "day" : "hour",
      retryAfterSec: null,
      message: null,
      hint: null,
    });
  }

  if (
    name.includes("codemismatch") ||
    name.includes("notauthorized") ||
    msg.includes("incorrect otp") ||
    msg.includes("isn't right") ||
    msg.includes("not authorized")
  ) {
    return "That code isn't right. Please try again.";
  }

  if (
    name.includes("expiredcode") ||
    msg.includes("expired") ||
    msg.includes("session expired")
  ) {
    return "This code has expired. Request a new one.";
  }

  if (
    name.includes("limitexceeded") ||
    name.includes("toomanyrequests") ||
    msg.includes("too many attempts")
  ) {
    return "Too many attempts. Please wait a moment and try again.";
  }

  if (name.includes("usernotconfirmed")) {
    return "This account needs a moment to finish setup. Please try again, or use a different email.";
  }

  if (name.includes("invalidparameter")) {
    return "We couldn't start sign-in with this email. Please check the address and try again.";
  }

  if (
    msg.includes("brevo") ||
    msg.includes("could not email") ||
    msg.includes("couldn't send the email")
  ) {
    return "We couldn't send the email just now. Please try again in a moment.";
  }

  if (
    name.includes("invalidlambda") ||
    name.includes("unexpectedlambda") ||
    msg.includes("invalidlambda")
  ) {
    return "We couldn't send the email just now. Please try again in a moment.";
  }

  if (
    name.includes("network") ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("load failed")
  ) {
    return "We couldn't reach YYEKAH. Check your connection and try again.";
  }

  if (
    msg.includes("cognito not configured") ||
    msg.includes("unexpected cognito") ||
    msg.includes("storefront uses cognito") ||
    msg.includes("sign-in isn't available")
  ) {
    return "Sign-in isn't available right now. Please try again later.";
  }

  if (
    msg.includes("enter your email") ||
    msg.includes("valid email") ||
    msg.includes("email is required")
  ) {
    return message;
  }

  if (message && !/[A-Z][a-zA-Z]+Exception/.test(message) && message.length < 180) {
    return message;
  }

  return FALLBACK;
}
