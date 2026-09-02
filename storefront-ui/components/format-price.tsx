"use client";

import { useFormatPrice, useFormatMoneyMinor } from "@/lib/use-format-price";

export function FormatPrice({
  amountMajor,
  currencyCode,
}: {
  amountMajor: number;
  currencyCode?: string | null;
}) {
  const format = useFormatPrice();
  return <>{format(amountMajor, currencyCode)}</>;
}

export function FormatMoneyMinor({ amountMinor }: { amountMinor: number }) {
  const format = useFormatMoneyMinor();
  return <>{format(amountMinor)}</>;
}
