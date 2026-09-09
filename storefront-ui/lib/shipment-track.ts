/** Customer-facing shipment tracking — URL only; no courier branding in UI. */

export function courierTrackUrl(trackingNumber: string): string {
  const id = trackingNumber.trim();
  return `https://www.delhivery.com/track/package/${encodeURIComponent(id)}`;
}

export const TRACK_COPY = {
  trackingNumber: "Tracking no.",
  copyTrackingNumber: "Copy tracking number",
  trackingCopied: "Tracking number copied",
  trackingPending:
    "Your tracking number appears here once your order ships.",
  trackEachPack:
    "Each shipped parcel has its own tracking number below.",
  latestCourierUpdate: "Latest courier update",
  openCarrierTracking: "Open carrier tracking",
} as const;

/** Map raw courier scan labels to plain customer language. */
export function friendlyCourierStatus(status: string): string {
  const s = status.trim().toLowerCase();
  if (s.includes("deliver") && !s.includes("out")) return "Delivered";
  if (s.includes("out for delivery") || s === "dispatched") return "Out for delivery";
  if (s.includes("transit") || s === "pending" || s === "manifested")
    return "In transit";
  if (s.includes("pickup") || s.includes("picked")) return "Shipped";
  return status.trim();
}

/** Short message for failed packs — hide ops ticket / restock jargon. */
export function customerPackExceptionMessage(
  note?: string | null,
  opts?: { shortPick?: boolean },
): string {
  if (opts?.shortPick) {
    return "We couldn't include every item. A refund was started for the missing pieces; the rest is still shipping.";
  }
  if (!note?.trim()) {
    return "We couldn't ship this parcel. A refund has been started.";
  }
  if (/refund/i.test(note)) {
    return "We couldn't ship this parcel. A refund has been started.";
  }
  return "We couldn't ship this parcel. See the Refund section for details.";
}
