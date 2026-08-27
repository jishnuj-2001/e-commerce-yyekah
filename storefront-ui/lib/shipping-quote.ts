import { API_CREDENTIALS } from "@/lib/customer-api";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export type ShippingQuote = {
  quoted: boolean;
  fromPin?: string;
  toPin?: string;
  listPaise?: number;
  chargedPaise?: number;
  discountPaise?: number;
  freeShipping?: boolean;
  provider?: string;
  message?: string;
};

export type ServiceabilityResult = {
  serviceable: boolean;
  provider?: string;
  fromPin?: string;
  toPin?: string;
  estimatedDays?: number | null;
  message?: string;
  stagingHint?: string;
};

export async function fetchShippingQuote(params: {
  toPin?: string;
  afterDiscountPaise: number;
  weightG?: number;
}): Promise<ShippingQuote> {
  const qs = new URLSearchParams();
  if (params.toPin) qs.set("toPin", params.toPin);
  qs.set("afterDiscountPaise", String(params.afterDiscountPaise));
  if (params.weightG != null) qs.set("weightG", String(params.weightG));
  const res = await fetch(`${API_URL}/shipping/quote?${qs}`, {
    headers: { "Content-Type": "application/json" },
    ...API_CREDENTIALS,
  });
  if (!res.ok) return { quoted: false };
  return res.json() as Promise<ShippingQuote>;
}

/** Destination PIN serviceability + ETA (warehouse fromPin resolved on the server). */
export async function fetchServiceability(
  toPin: string,
): Promise<ServiceabilityResult | null> {
  const pin = toPin.replace(/\D/g, "").slice(0, 6);
  if (pin.length !== 6) return null;
  const res = await fetch(
    `${API_URL}/shipping/serviceability?pin=${encodeURIComponent(pin)}`,
  );
  if (!res.ok) return null;
  return res.json() as Promise<ServiceabilityResult>;
}
