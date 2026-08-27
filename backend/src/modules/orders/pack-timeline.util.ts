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

type PackRow = {
  id: string;
  sequence: number;
  label: string;
  status: string;
  awbCode: string | null;
  exceptionNote: string | null;
  warehouse?: { city: string } | null;
  shipment?: {
    awbCode: string | null;
    pickupScheduledAt: Date | null;
    scans?: {
      status: string;
      location: string | null;
      instructions: string | null;
      scannedAt: Date;
    }[];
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
  if (lower.includes('pack delivered') || lower.includes('delivered')) {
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

/** One row per milestone — keep the earliest timestamp for each label. */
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

/** Customer-facing milestones for one pack — no courier scan replay. */
export function buildPackTimeline(
  pack: PackRow,
  order: { paidAt: Date | null; createdAt: Date; updatedAt: Date },
  statusEvents: StatusEventRow[],
): PackTimelineEvent[] {
  const events: PackTimelineEvent[] = [];
  const fallbackAt = (order.paidAt ?? order.createdAt).toISOString();
  const city = pack.warehouse?.city?.trim();

  for (const e of statusEvents) {
    if (!noteTargetsPack(pack, e.note)) continue;
    const parsed = parsePackMilestone(e.note || '');
    if (parsed) {
      events.push({ ...parsed, at: e.createdAt.toISOString() });
    }
  }

  const labels = new Set(events.map((e) => e.label));

  if (
    !labels.has('Preparing') &&
    ['PICKING', 'PACKING', 'PACKED', 'LABELLED', 'SHIPPED', 'DELIVERED'].includes(
      pack.status,
    )
  ) {
    events.push({
      kind: 'fulfillment',
      label: 'Preparing',
      detail: city
        ? `We're preparing your items in ${city}.`
        : "We're preparing your items.",
      at: fallbackAt,
    });
    labels.add('Preparing');
  }
  if (
    !labels.has('Ready') &&
    ['PACKED', 'LABELLED', 'SHIPPED', 'DELIVERED'].includes(pack.status)
  ) {
    events.push({
      kind: 'fulfillment',
      label: 'Ready',
      detail: 'Packed and ready to ship.',
      at: fallbackAt,
    });
    labels.add('Ready');
  }
  if (
    !labels.has('Shipped') &&
    ['SHIPPED', 'DELIVERED'].includes(pack.status)
  ) {
    events.push({
      kind: 'courier',
      label: 'Shipped',
      detail: 'On the way to you.',
      at: pack.shipment?.pickupScheduledAt?.toISOString() ?? fallbackAt,
    });
    labels.add('Shipped');
  }
  if (pack.status === 'DELIVERED' && !labels.has('Delivered')) {
    events.push({
      kind: 'courier',
      label: 'Delivered',
      detail: 'Delivered to your address.',
      at: fallbackAt,
    });
  }
  if (
    (pack.status === 'EXCEPTION' || pack.status === 'CANCELLED') &&
    !labels.has("Couldn't ship")
  ) {
    events.push({
      kind: 'refund',
      label: "Couldn't ship",
      detail:
        'This pack could not be shipped. A refund has been started.',
      at: fallbackAt,
    });
  }

  return collapseMilestones(events);
}

export function buildAllPackTimelines(
  order: {
    paidAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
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
