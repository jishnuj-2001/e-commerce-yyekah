export type PackTimelineEvent = {
  kind: 'payment' | 'fulfillment' | 'courier' | 'refund';
  label: string;
  detail: string;
  at: string;
};

type StatusEventRow = {
  status: string;
  note: string | null;
  createdAt: Date;
};

type PackScanRow = {
  status: string;
  statusType?: string | null;
  location: string | null;
  instructions: string | null;
  scannedAt: Date;
};

type PackRow = {
  id: string;
  sequence: number;
  label: string;
  status: string;
  awbCode: string | null;
  exceptionNote: string | null;
  updatedAt?: Date;
  warehouse?: { city: string } | null;
  shipment?: {
    awbCode: string | null;
    pickupScheduledAt: Date | null;
    scans?: PackScanRow[];
  } | null;
};

const MILESTONE_ORDER = [
  'Preparing',
  'Ready',
  'Shipped',
  'Delivered',
  "Couldn't ship",
] as const;

type MilestoneLabel = (typeof MILESTONE_ORDER)[number];

function packLetter(sequence: number) {
  return String.fromCharCode(64 + sequence);
}

function noteTargetsPack(pack: PackRow, note: string | null): boolean {
  if (!note) return false;

  if (/^Order complete\b/i.test(note.trim())) return false;
  if (/^Order placed\b/i.test(note.trim())) return false;
  if (/^Order cancelled\b/i.test(note.trim())) return false;
  if (/^Payment captured\b/i.test(note) && !/\bPack [A-Z0-9]+\b/i.test(note)) {
    return false;
  }
  if (/^Recovered:/i.test(note.trim())) return false;

  const letter = packLetter(pack.sequence);
  if (new RegExp(`\\bPack ${letter}\\b`, 'i').test(note)) return true;
  if (new RegExp(`\\bPack ${pack.sequence}\\b`, 'i').test(note)) return true;

  const awb = pack.awbCode || pack.shipment?.awbCode;
  if (awb && note.includes(awb)) return true;

  return false;
}

function parsePackMilestone(
  note: string,
): { label: MilestoneLabel; detail: string; kind: PackTimelineEvent['kind'] } | null {
  const lower = note.toLowerCase();
  if (lower.includes('pick started') || lower.includes('pick complete')) {
    return {
      kind: 'fulfillment',
      label: 'Preparing',
      detail: 'We’re getting your items ready.',
    };
  }
  if (lower.includes('pack complete')) {
    return {
      kind: 'fulfillment',
      label: 'Ready',
      detail: 'Packed and ready to ship.',
    };
  }
  if (lower.includes('waybill') || lower.includes('label')) {
    return {
      kind: 'fulfillment',
      label: 'Ready',
      detail: 'Packed and ready to ship.',
    };
  }
  if (/\bEXCEPTION\b/.test(note) || /\bPack [A-Z] EXCEPTION/i.test(note)) {
    return {
      kind: 'refund',
      label: "Couldn't ship",
      detail: 'This pack could not be shipped. A refund has been started.',
    };
  }
  if (/\bpack delivered\b/i.test(note)) {
    return {
      kind: 'courier',
      label: 'Delivered',
      detail: 'Delivered to your address.',
    };
  }
  if (lower.includes('shipped') || lower.includes('pickup scheduled')) {
    return {
      kind: 'courier',
      label: 'Shipped',
      detail: 'On the way to you.',
    };
  }
  return null;
}

function milestoneRank(label: string): number {
  const idx = MILESTONE_ORDER.indexOf(label as MilestoneLabel);
  return idx >= 0 ? idx : 99;
}

function collapseMilestones(events: PackTimelineEvent[]): PackTimelineEvent[] {
  const byLabel = new Map<string, PackTimelineEvent>();
  for (const e of events) {
    const existing = byLabel.get(e.label);
    if (!existing || new Date(e.at).getTime() < new Date(existing.at).getTime()) {
      byLabel.set(e.label, e);
    }
  }
  return [...byLabel.values()].sort(
    (a, b) =>
      milestoneRank(a.label) - milestoneRank(b.label) ||
      new Date(a.at).getTime() - new Date(b.at).getTime(),
  );
}

function courierScanLabel(status: string, statusType?: string | null): string {
  const type = (statusType || '').toUpperCase();
  const s = status.trim().toLowerCase();
  if (type === 'DL' || (s.includes('deliver') && !s.includes('out'))) {
    return 'Delivered';
  }
  if (s.includes('out for delivery') || type === 'OFD') return 'Out for delivery';
  if (type === 'RT' || s.includes('rto') || s.includes('return to origin')) {
    return 'Returning to warehouse';
  }
  if (
    type === 'UD' ||
    s.includes('transit') ||
    s === 'pending' ||
    s === 'manifested' ||
    s.includes('dispatched')
  ) {
    return 'In transit';
  }
  if (s.includes('pickup') || s.includes('picked')) return 'Shipped';
  return status.trim() || 'Courier update';
}

function isDeliveredScan(sc: PackScanRow): boolean {
  const type = (sc.statusType || '').toUpperCase();
  const s = sc.status.trim().toLowerCase();
  return type === 'DL' || (s.includes('deliver') && !s.includes('out'));
}

function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

/** Never let later steps stamp an earlier clock than a previous step. */
function clampMonotonic(events: PackTimelineEvent[]): PackTimelineEvent[] {
  let last = 0;
  return events.map((e) => {
    let t = new Date(e.at).getTime();
    if (Number.isNaN(t)) t = last;
    if (t < last) t = last;
    last = t;
    return { ...e, at: new Date(t).toISOString() };
  });
}

/**
 * Customer status updates: fulfillment milestones with real times, then courier scans.
 * Never stamp Ready / Shipped / Delivered with order paidAt.
 */
export function buildPackTimeline(
  pack: PackRow,
  order: {
    paidAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    deliveredAt?: Date | null;
  },
  statusEvents: StatusEventRow[],
): PackTimelineEvent[] {
  const city = pack.warehouse?.city?.trim();
  const scans = pack.shipment?.scans ?? [];
  const fromNotes: PackTimelineEvent[] = [];

  for (const e of statusEvents) {
    if (!noteTargetsPack(pack, e.note)) continue;
    const parsed = parsePackMilestone(e.note || '');
    if (parsed) {
      fromNotes.push({ ...parsed, at: e.createdAt.toISOString() });
    }
  }

  const milestones = collapseMilestones(
    fromNotes.filter((e) => e.label === 'Preparing' || e.label === 'Ready'),
  );
  const labels = new Set(milestones.map((e) => e.label));
  const preparingFallback = iso(order.paidAt) ?? iso(order.createdAt);

  if (
    !labels.has('Preparing') &&
    ['PICKING', 'PACKING', 'PACKED', 'LABELLED', 'SHIPPED', 'DELIVERED'].includes(
      pack.status,
    )
  ) {
    milestones.push({
      kind: 'fulfillment',
      label: 'Preparing',
      detail: city
        ? `We're preparing your items in ${city}.`
        : "We're preparing your items.",
      at: preparingFallback!,
    });
    labels.add('Preparing');
  }

  // Ready must be a real pack/waybill time — never pay time.
  if (
    !labels.has('Ready') &&
    ['PACKED', 'LABELLED'].includes(pack.status)
  ) {
    const readyAt = iso(pack.updatedAt);
    if (readyAt) {
      milestones.push({
        kind: 'fulfillment',
        label: 'Ready',
        detail: 'Packed and ready to ship.',
        at: readyAt,
      });
      labels.add('Ready');
    }
  }

  const fulfillment = collapseMilestones(milestones).filter(
    (e) => e.label === 'Preparing' || e.label === 'Ready',
  );

  const scanEvents: PackTimelineEvent[] = scans.map((sc) => ({
    kind: 'courier' as const,
    label: courierScanLabel(sc.status, sc.statusType),
    detail: [sc.location, sc.instructions].filter(Boolean).join(' · '),
    at: sc.scannedAt.toISOString(),
  }));

  const events: PackTimelineEvent[] = [...fulfillment, ...scanEvents];
  const hasShippedScan = scanEvents.some((e) => e.label === 'Shipped');
  const deliveredScan = [...scans].reverse().find(isDeliveredScan);

  if (
    !hasShippedScan &&
    !scanEvents.length &&
    ['SHIPPED', 'DELIVERED'].includes(pack.status)
  ) {
    const shippedAt = iso(pack.shipment?.pickupScheduledAt);
    if (shippedAt) {
      events.push({
        kind: 'courier',
        label: 'Shipped',
        detail: 'On the way to you.',
        at: shippedAt,
      });
    }
  }

  if (pack.status === 'DELIVERED' && !deliveredScan) {
    const deliveredAt =
      iso(order.deliveredAt) ?? iso(pack.updatedAt);
    if (deliveredAt) {
      events.push({
        kind: 'courier',
        label: 'Delivered',
        detail: 'Delivered to your address.',
        at: deliveredAt,
      });
    }
  }

  if (
    (pack.status === 'EXCEPTION' || pack.status === 'CANCELLED') &&
    !events.some((e) => e.label === "Couldn't ship")
  ) {
    const failAt =
      iso(fromNotes.find((e) => e.label === "Couldn't ship")?.at) ??
      iso(pack.updatedAt) ??
      iso(order.updatedAt);
    events.push({
      kind: 'refund',
      label: "Couldn't ship",
      detail: 'This pack could not be shipped. A refund has been started.',
      at: failAt!,
    });
  }

  events.sort(
    (a, b) =>
      new Date(a.at).getTime() - new Date(b.at).getTime() ||
      milestoneRank(a.label) - milestoneRank(b.label),
  );
  return clampMonotonic(events);
}

export function buildAllPackTimelines(
  order: {
    paidAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    deliveredAt?: Date | null;
    statusEvents?: StatusEventRow[];
  },
  packs: PackRow[],
): Map<string, PackTimelineEvent[]> {
  const statusEv = order.statusEvents ?? [];
  const map = new Map<string, PackTimelineEvent[]>();
  for (const pack of packs) {
    map.set(pack.id, buildPackTimeline(pack, order, statusEv));
  }
  return map;
}
