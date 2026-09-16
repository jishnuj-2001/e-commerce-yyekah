import type { FinanceReport } from "@/lib/api";

type GstTax = NonNullable<FinanceReport["tax"]>;

function csvEscape(v: string | number) {
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function downloadCsv(filename: string, rows: string[][]) {
  const body = rows.map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadCsvWithLoader(
  filename: string,
  rows: string[][],
  onBusy: (busy: boolean) => void,
) {
  onBusy(true);
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  try {
    downloadCsv(filename, rows);
    await new Promise<void>((resolve) => setTimeout(resolve, 400));
  } finally {
    onBusy(false);
  }
}

export const GST_CA_EXPORTS: {
  id: string;
  title: string;
  info: string;
  filename: (from: string, to: string) => string;
  buildRows: (tax: GstTax) => string[][];
}[] = [
  {
    id: "invoices",
    title: "Sales invoices",
    info: "Invoice-level sales register for your CA — line items for GSTR-1 B2B/B2C reporting.",
    filename: (from, to) => `yyekah-invoices-${from}-${to}.csv`,
    buildRows: (tax) => [
      [
        "Invoice",
        "Order",
        "Date",
        "Place of supply",
        "Type",
        "Taxable",
        "CGST",
        "SGST",
        "IGST",
        "Total",
      ],
      ...tax.invoices.map((i) => [
        i.invoiceNo,
        i.orderNumber,
        i.date.slice(0, 10),
        i.placeOfSupply,
        i.interState ? "IGST" : "CGST+SGST",
        (i.taxablePaise / 100).toFixed(2),
        (i.cgstPaise / 100).toFixed(2),
        (i.sgstPaise / 100).toFixed(2),
        (i.igstPaise / 100).toFixed(2),
        (i.totalPaise / 100).toFixed(2),
      ]),
    ],
  },
  {
    id: "hsn",
    title: "HSN summary",
    info: "HSN-wise sales totals for GSTR-1 Table 12.",
    filename: (from, to) => `yyekah-hsn-${from}-${to}.csv`,
    buildRows: (tax) => [
      ["HSN", "GST %", "Qty", "Taxable", "Tax"],
      ...tax.byHsn.map((h) => [
        h.hsn,
        String(h.gstPct),
        String(h.lines),
        (h.taxablePaise / 100).toFixed(2),
        (h.taxPaise / 100).toFixed(2),
      ]),
    ],
  },
  {
    id: "credit-notes",
    title: "Credit notes",
    info: "Sales returns and refund adjustments for GSTR-1 credit-note reporting.",
    filename: (from, to) => `yyekah-credit-notes-${from}-${to}.csv`,
    buildRows: (tax) => [
      ["CN", "Order", "Date", "Amount", "Taxable", "CGST", "SGST", "IGST"],
      ...(tax.creditNotes ?? []).map((c) => [
        c.creditNoteNumber,
        c.orderNumber,
        c.date.slice(0, 10),
        (c.amountPaise / 100).toFixed(2),
        (c.taxablePaise / 100).toFixed(2),
        (c.cgstPaise / 100).toFixed(2),
        (c.sgstPaise / 100).toFixed(2),
        (c.igstPaise / 100).toFixed(2),
      ]),
    ],
  },
  {
    id: "purchases",
    title: "Purchases / ITC",
    info: "Approved vendor bills with GSTIN, bill no, date, tax split, and bill file.",
    filename: (from, to) => `yyekah-purchases-${from}-${to}.csv`,
    buildRows: (tax) => [
      [
        "Title",
        "Category",
        "Vendor",
        "GSTIN",
        "Bill",
        "Bill date",
        "Amount",
        "Taxable",
        "CGST",
        "SGST",
        "IGST",
        "ITC",
        "Bill URL",
      ],
      ...(tax.purchases ?? []).map((p) => [
        p.title,
        p.category,
        p.vendorName ?? "",
        p.vendorGstin ?? "",
        p.billNumber ?? "",
        p.billDate ? p.billDate.slice(0, 10) : "",
        (p.amountPaise / 100).toFixed(2),
        ((p.taxablePaise ?? 0) / 100).toFixed(2),
        (p.cgstPaise / 100).toFixed(2),
        (p.sgstPaise / 100).toFixed(2),
        (p.igstPaise / 100).toFixed(2),
        p.itcEligible ? "Y" : "N",
        p.billUrl ?? "",
      ]),
    ],
  },
];
