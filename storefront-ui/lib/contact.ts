import type { CustomerProfile } from "@/lib/customer-api";

/** Account has a usable email for receipts, support replies, and announcements. */
export function hasVerifiedEmail(
  user: Pick<CustomerProfile, "email" | "emailVerified"> | null | undefined,
): boolean {
  const email = user?.email?.trim();
  if (!email || !email.includes("@")) return false;
  if (user?.emailVerified === false) return false;
  return true;
}

/** Deep-link to Profile to add/verify email (optional return path after). */
export function profileAddEmailHref(opts?: { next?: string }) {
  const q = new URLSearchParams({ tab: "profile", need: "email" });
  if (opts?.next) q.set("next", opts.next);
  return `/account?${q.toString()}`;
}
