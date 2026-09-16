import { isValidIndianPincode } from "@/lib/validation";

/** Default warehouse/origin pin until live warehouse lookup is exposed on storefront. */
const DEFAULT_ORIGIN_PIN = "560038";
const DISPATCH_MIN_DAYS = 2;
const DISPATCH_MAX_DAYS = 4;

function estimateTransitDays(fromPincode: string, toPincode: string): number {
  const from = fromPincode.replace(/\D/g, "");
  const to = toPincode.replace(/\D/g, "");
  if (from.length < 3 || to.length < 3) return 6;
  if (from.slice(0, 3) === to.slice(0, 3)) return 2;
  if (from[0] === to[0]) return 4;
  return 6;
}

function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export type DeliveryEstimate = {
  transitDays: number;
  dispatchLabel: string;
  deliveryLabel: string;
  detail: string;
  serviceable?: boolean;
  message?: string;
};

/**
 * Build ETA for a destination PIN (checkout/cart selected address).
 * Pass `transitDays` from Delhivery serviceability when available.
 */
export function getDeliveryEstimate(
  toPincode: string,
  options?: {
    originPincode?: string;
    transitDays?: number | null;
    serviceable?: boolean;
    message?: string;
  },
): DeliveryEstimate | null {
  if (!isValidIndianPincode(toPincode)) return null;
  const origin = options?.originPincode || DEFAULT_ORIGIN_PIN;
  const transitDays =
    options?.transitDays != null && options.transitDays > 0
      ? options.transitDays
      : estimateTransitDays(origin, toPincode);
  const minTotal = DISPATCH_MIN_DAYS + transitDays;
  const maxTotal = DISPATCH_MAX_DAYS + transitDays + 1;
  const from = new Date();
  const earliest = addWorkingDays(from, minTotal);
  const latest = addWorkingDays(from, maxTotal);
  return {
    transitDays,
    dispatchLabel: "Dispatches in 2–4 working days after confirmation",
    deliveryLabel: `${formatShortDate(earliest)} – ${formatShortDate(latest)}`,
    detail: `Estimated delivery ${formatShortDate(earliest)} – ${formatShortDate(latest)} (working days, after dispatch).`,
    serviceable: options?.serviceable,
    message: options?.message,
  };
}
