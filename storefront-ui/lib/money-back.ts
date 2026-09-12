import type { CustomerOrder } from "@/lib/customer-api";

function shippableQty(line: { quantity: number; failedQty?: number }) {
  return Math.max(0, line.quantity - (line.failedQty ?? 0));
}

export type MoneyBackPiece = {
  productName: string;
  size?: string;
  quantity?: number;
  imageUrl?: string | null;
};

export type MoneyBackRow = NonNullable<CustomerOrder["refunds"]>[number];

/** Units that never left the warehouse — not returnable. */
export function failedMerchandise(order: CustomerOrder): MoneyBackPiece[] {
  const out: MoneyBackPiece[] = [];
  for (const pack of order.packs ?? []) {
    for (const line of pack.items ?? []) {
      const failed = line.failedQty ?? 0;
      if (failed < 1) continue;
      out.push({
        productName: line.productName,
        size: line.size,
        quantity: failed,
        imageUrl: line.imageUrl,
      });
    }
  }
  return out;
}

export function piecesFromBreakup(
  row: MoneyBackRow | undefined,
): MoneyBackPiece[] {
  return (row?.breakup?.lines ?? []).map((l) => ({
    productName: l.productName,
    size: l.size,
    quantity: l.quantity,
  }));
}

function namesLookFailed(
  pieces: MoneyBackPiece[],
  failed: MoneyBackPiece[],
): boolean {
  if (!pieces.length || !failed.length) return false;
  const failNames = new Set(failed.map((p) => p.productName.toLowerCase()));
  return pieces.some((p) => failNames.has(p.productName.toLowerCase()));
}

export function moneyBackKind(
  row: Pick<MoneyBackRow, "type" | "category" | "refundSource"> | undefined,
  pieces: MoneyBackPiece[],
  failed: MoneyBackPiece[],
): "return" | "cancel" | "unshipped" | "rto" | "refund" {
  const source = row?.refundSource;
  if (source === "RETURN" || row?.type === "RETURN") return "return";
  if (source === "CANCEL" || row?.category === "CANCEL_ORDER") return "cancel";
  if (source === "RTO") return "rto";
  if (source === "SHORT_PICK" || source === "PACK_FAIL") return "unshipped";
  if (
    namesLookFailed(pieces, failed) ||
    (!pieces.length && failed.length > 0 && row?.type === "REFUND_REQUEST")
  ) {
    return "unshipped";
  }
  if (!row && failed.length > 0) return "unshipped";
  return "refund";
}

export function moneyBackTitle(kind: ReturnType<typeof moneyBackKind>): string {
  switch (kind) {
    case "return":
      return "Return";
    case "cancel":
      return "Cancelled";
    case "unshipped":
      return "Couldn't ship";
    case "rto":
      return "Returned to us";
    default:
      return "Refund";
  }
}

function piecePhrase(pieces: MoneyBackPiece[]): string {
  const names = [...new Set(pieces.map((p) => p.productName).filter(Boolean))];
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length > 2) {
    return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
  }
  return "This piece";
}

export function moneyBackDetail(
  kind: ReturnType<typeof moneyBackKind>,
  pieces: MoneyBackPiece[],
  paid: boolean,
): string {
  const method = paid
    ? "Paid to your original payment method."
    : "Refund to your original payment method once it is paid.";
  if (kind === "unshipped") {
    const who = pieces.length ? piecePhrase(pieces) : "This piece";
    const verb = pieces.length > 1 ? "weren’t" : "wasn’t";
    return `${who} ${verb} available to ship. ${method}`;
  }
  if (kind === "rto") {
    return `The courier could not complete delivery. ${method}`;
  }
  if (kind === "return") {
    return `Refund for your return. ${method}`;
  }
  if (kind === "cancel") {
    return `Refund after this order was cancelled. ${method}`;
  }
  return method;
}

/** Return / review only units that actually arrived. */
export function deliveredActionLines(order: CustomerOrder): {
  id: string;
  productId?: string | null;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
}[] {
  const packs = order.packs ?? [];
  if (!packs.length) return [];
  const byId = new Map<
    string,
    {
      id: string;
      productId?: string | null;
      productName: string;
      imageUrl?: string | null;
      size: string;
      quantity: number;
    }
  >();
  for (const pack of packs) {
    if (pack.status !== "DELIVERED") continue;
    for (const line of pack.items) {
      if (!line.id) continue;
      const qty = shippableQty(line);
      if (qty < 1) continue;
      const prev = byId.get(line.id);
      if (prev) {
        prev.quantity += qty;
        continue;
      }
      byId.set(line.id, {
        id: line.id,
        productId: line.productId,
        productName: line.productName,
        imageUrl: line.imageUrl,
        size: line.size,
        quantity: qty,
      });
    }
  }
  return [...byId.values()];
}
