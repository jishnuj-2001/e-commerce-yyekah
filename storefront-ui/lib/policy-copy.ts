/** Market + store facts for policy pages. No infrastructure vendor names. */

export type PolicyFacts = {
  returnWindowDays?: number | null;
  returnShipBackDays?: number | null;
  returnsEnabled?: boolean | null;
  reverseMode?: string | null;
  supportEmail?: string | null;
  freeShippingMinPaise?: number | null;
  paymentMethods?: string[] | null;
  legalEntityName?: string | null;
  gstin?: string | null;
  cookieBannerEnabled?: boolean | null;
  grievanceOfficerName?: string | null;
  grievanceOfficerEmail?: string | null;
  grievanceOfficerPhone?: string | null;
  grievanceOfficerDesignation?: string | null;
};

function daysLabel(n: number) {
  return `${n} day${n === 1 ? "" : "s"}`;
}

function inrFromPaise(paise?: number | null) {
  if (paise == null || paise <= 0) return null;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function supportOf(facts: PolicyFacts | null | undefined) {
  return facts?.supportEmail?.trim() || "hello@yyekah.com";
}

function returnsOff(facts: PolicyFacts | null | undefined) {
  return (
    facts?.returnsEnabled === false || facts?.reverseMode === "DISABLED"
  );
}

function reverseHow(facts: PolicyFacts | null | undefined) {
  if (returnsOff(facts)) {
    return `Returns are not offered in this market. Write to ${supportOf(facts)} from your order if a piece arrived damaged or wrong.`;
  }
  if (facts?.reverseMode === "SELF_SHIP") {
    return "After approval you ship to the warehouse we email you, then submit tracking from Account → Support.";
  }
  return "After approval we book a reverse pickup at the delivery address.";
}

function sellerLine(facts: PolicyFacts | null | undefined) {
  return [facts?.legalEntityName, facts?.gstin]
    .filter((v) => v?.trim())
    .join(" · ");
}

function paymentsLine(facts: PolicyFacts | null | undefined) {
  return (facts?.paymentMethods ?? ["UPI", "Cards", "Netbanking", "Wallets"]).join(
    ", ",
  );
}

function freeShippingLine(facts: PolicyFacts | null | undefined) {
  const amount = inrFromPaise(facts?.freeShippingMinPaise);
  return amount
    ? amount
    : "the threshold shown at checkout";
}

export function policyTokens(facts: PolicyFacts | null | undefined) {
  const windowDays = facts?.returnWindowDays ?? 1;
  const shipBack = facts?.returnShipBackDays ?? 7;
  return {
    return_window: daysLabel(windowDays),
    ship_back: daysLabel(shipBack),
    support_email: supportOf(facts),
    free_shipping: freeShippingLine(facts),
    payments: paymentsLine(facts),
    legal_entity: facts?.legalEntityName?.trim() || "",
    gstin: facts?.gstin?.trim() || "",
    seller: sellerLine(facts),
    reverse_how: reverseHow(facts),
    grievance_name: facts?.grievanceOfficerName?.trim() || "",
    grievance_email: facts?.grievanceOfficerEmail?.trim() || "",
    grievance_phone: facts?.grievanceOfficerPhone?.trim() || "",
    grievance_designation: facts?.grievanceOfficerDesignation?.trim() || "",
  };
}

export function applyPolicyTokens(
  text: string,
  facts: PolicyFacts | null | undefined,
) {
  const tokens = policyTokens(facts);
  const filled = text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (full, key: string) => {
    const value = tokens[key.toLowerCase() as keyof typeof tokens];
    return value == null || value === "" ? full : value;
  });
  return softenInfraNames(filled);
}

/** Shopper copy should not advertise internal vendors. */
function softenInfraNames(text: string) {
  return text
    .replace(/Amazon Cognito/gi, "email one-time code")
    .replace(/\bCognito\b/gi, "email one-time code")
    .replace(/\bRazorpay\b/gi, "checkout")
    .replace(/\bDelhivery\b/gi, "our courier")
    .replace(/\bBrevo\b/gi, "email");
}

export function policyDek(
  slug: string,
  facts: PolicyFacts | null | undefined,
): string | null {
  if (!facts) return null;
  const windowDays = facts.returnWindowDays ?? 1;
  const shipBack = facts.returnShipBackDays ?? 7;

  if (slug === "returns") {
    if (returnsOff(facts)) return "Returns are not offered in this market";
    return `Raise within ${daysLabel(windowDays)} of delivery · ship back in ${daysLabel(shipBack)}`;
  }
  if (slug === "refunds") {
    return "5–7 banking days after QC · original payment method";
  }
  if (slug === "shipping") {
    const amount = inrFromPaise(facts.freeShippingMinPaise);
    return amount
      ? `2–4 working days to dispatch · free over ${amount}`
      : "2–4 working days to dispatch · PIN check at checkout";
  }
  if (slug === "privacy") {
    return "Email one-time code · we do not store cards";
  }
  if (slug === "terms") {
    return "Prices include tax where shown · original payment method";
  }
  if (slug === "grievance") {
    return "We acknowledge within 48 hours";
  }
  return null;
}

function grievanceOfficerBlock(facts: PolicyFacts | null | undefined) {
  const name = facts?.grievanceOfficerName?.trim();
  const designation = facts?.grievanceOfficerDesignation?.trim();
  const email = facts?.grievanceOfficerEmail?.trim();
  const phone = facts?.grievanceOfficerPhone?.trim();
  if (!name && !email) return null;
  const lines = ["Grievance officer"];
  if (name) lines.push(designation ? `${name} · ${designation}` : name);
  if (email) lines.push(`Email: ${email}`);
  if (phone) lines.push(`Phone: ${phone}`);
  return lines.join("\n\n");
}

/** Live market/legal lines only — never infrastructure vendors. */
export function policyLiveLead(
  slug: string,
  facts: PolicyFacts | null | undefined,
): string | null {
  if (slug === "returns" && returnsOff(facts)) {
    return reverseHow(facts);
  }
  if (slug === "grievance") {
    return grievanceOfficerBlock(facts);
  }
  return null;
}
