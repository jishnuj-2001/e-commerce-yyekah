/** True when the stored identifier is a real email address. */
export function customerHasEmail(email: string) {
  return email.includes("@");
}

export function customerPrimaryLabel(c: {
  name: string | null;
  email: string;
  phone?: string | null;
}) {
  if (c.name?.trim()) return c.name.trim();
  if (customerHasEmail(c.email)) return c.email;
  if (c.phone?.trim()) return c.phone.trim();
  return c.email || "Customer";
}

/** Subtitle line for search results / tables — avoids duplicate phone display. */
export function customerMetaLine(c: {
  email: string;
  phone?: string | null;
  city?: string | null;
  orders?: number;
}) {
  const parts: string[] = [];
  const email = c.email.trim();
  const phone = (c.phone ?? "").trim();
  const digits = (s: string) => s.replace(/\D/g, "");

  if (customerHasEmail(email)) {
    parts.push(email);
    if (phone && digits(phone) !== digits(email)) parts.push(phone);
  } else if (phone) {
    parts.push(phone);
  } else if (email) {
    parts.push(email);
  }

  if (c.city?.trim()) parts.push(c.city.trim());
  if (c.orders && c.orders > 0) {
    parts.push(`${c.orders} order${c.orders === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

/** Email field on create order — skip when list key is phone-only. */
export function customerEmailForForm(c: { email: string }) {
  return customerHasEmail(c.email) ? c.email : "";
}

/** Profile / API lookup key. */
export function customerProfileKey(c: { email: string; phone?: string | null }) {
  if (customerHasEmail(c.email)) return c.email;
  if (c.phone?.trim()) return c.phone.trim();
  return c.email;
}
