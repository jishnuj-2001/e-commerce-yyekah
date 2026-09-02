/** Indian state GST codes (first 2 digits of GSTIN / place of supply). */
export const INDIAN_STATE_CODES: Record<string, string> = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
};

export function gstinFormatOk(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(gstin.trim());
}

export function sellerStateFromGstin(gstin: string): {
  stateCode: string;
  stateName: string;
} | null {
  const trimmed = gstin.trim();
  if (!/^\d{2}/.test(trimmed)) return null;
  const stateCode = trimmed.slice(0, 2);
  const stateName = INDIAN_STATE_CODES[stateCode];
  if (!stateName) return { stateCode, stateName: `State ${stateCode}` };
  return { stateCode, stateName };
}

/** Shopify-style CGST / SGST / IGST matrix for a single GST slab (read-only explainer). */
export function gstSplitMatrix(gstPercent: number, homeStateName: string) {
  const half = gstPercent / 2;
  return [
    {
      shopifyLabel: "Country tax",
      taxType: "CGST",
      ratePercent: half,
      behavior: "Always on domestic taxable supplies",
    },
    {
      shopifyLabel: `Regions — ${homeStateName}`,
      taxType: "SGST",
      ratePercent: half,
      behavior: "Added to country tax (intra-state orders)",
    },
    {
      shopifyLabel: "Regions — all other states",
      taxType: "IGST",
      ratePercent: gstPercent,
      behavior: "Instead of country tax (inter-state orders)",
    },
  ];
}

export function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
