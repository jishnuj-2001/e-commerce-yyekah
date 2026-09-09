/** Units still expected to leave the warehouse on this pack line. */
export function packLineShippableQty(line: {
  quantity: number;
  failedQty?: number | null;
}): number {
  return Math.max(0, line.quantity - (line.failedQty ?? 0));
}
