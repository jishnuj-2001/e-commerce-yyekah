/** Shared shopper validation helpers (storefront). */

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function isValidIndianMobile(raw: string): boolean {
  const d = digitsOnly(raw);
  if (d.length === 10) return /^[6-9]\d{9}$/.test(d);
  if (d.length === 12 && d.startsWith("91")) return /^91[6-9]\d{9}$/.test(d);
  return false;
}

/** Validate national number for a dial code (India strict; others length-based). */
export function isValidMobileForDial(dial: string, national: string): boolean {
  const d = dial.replace(/\D/g, "");
  const n = digitsOnly(national);
  if (d === "91") return /^[6-9]\d{9}$/.test(n);
  return n.length >= 7 && n.length <= 12;
}

export function normalizeIndianMobile(raw: string): string {
  const d = digitsOnly(raw);
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith("91")) return `+${d}`;
  return raw.trim();
}

export function normalizeMobileE164(dial: string, national: string): string {
  const d = dial.replace(/\D/g, "");
  const n = digitsOnly(national);
  if (d === "91") return normalizeIndianMobile(n);
  return `+${d}${n}`;
}

/** Practical email check — not full RFC. */
export function isValidEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function isValidIndianPincode(raw: string): boolean {
  return /^[1-9]\d{5}$/.test(digitsOnly(raw));
}

/** Country-aware postal validation — India uses 6-digit PIN; others allow common formats. */
export function isValidPostalCode(countryCode: string, raw: string): boolean {
  const country = (countryCode || "IN").toUpperCase();
  const value = raw.trim();
  if (country === "IN") return isValidIndianPincode(value);
  return /^[A-Z0-9][A-Z0-9\s-]{2,11}$/i.test(value);
}

export function postalCodeLabel(countryCode: string): string {
  return (countryCode || "IN").toUpperCase() === "IN"
    ? "PIN code"
    : "Postal code";
}

export function loginIdentityError(
  tab: "phone" | "email",
  phone: string,
  email: string,
  dial = "91",
): string | null {
  if (tab === "phone") {
    if (!digitsOnly(phone)) return "Enter your mobile number";
    if (!isValidMobileForDial(dial, phone)) {
      return dial === "91"
        ? "Enter a valid 10-digit Indian mobile number"
        : "Enter a valid mobile number";
    }
    return null;
  }
  if (!email.trim()) return "Enter your email";
  if (!isValidEmail(email)) return "Enter a valid email address";
  return null;
}

export function profileFormError(input: {
  name: string;
  email: string;
  phone: string;
  phoneDial?: string;
}): string | null {
  if (input.email.trim() && !isValidEmail(input.email)) {
    return "Enter a valid email address";
  }
  if (input.phone.trim()) {
    const dial = input.phoneDial || "91";
    if (!isValidMobileForDial(dial, input.phone)) {
      return dial === "91"
        ? "Enter a valid 10-digit Indian mobile number"
        : "Enter a valid mobile number";
    }
  }
  if (!input.email.trim() && !input.phone.trim()) {
    return "Add an email or mobile number";
  }
  return null;
}

export function isValidE164OrIndianMobile(raw: string): boolean {
  const compact = raw.trim().replace(/[\s()-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return true;
  return isValidIndianMobile(raw);
}

export function addressFormError(input: {
  fullName: string;
  phone: string;
  phoneDial?: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  countryCode?: string;
}): string | null {
  if (!input.fullName.trim()) return "Full name is required";
  const country = (input.countryCode || "IN").toUpperCase();
  // Inline form passes national + dial; saved addresses store E.164 (+…).
  if (input.phoneDial) {
    if (!isValidMobileForDial(input.phoneDial, input.phone)) {
      return input.phoneDial.replace(/\D/g, "") === "91"
        ? "Enter a valid 10-digit Indian mobile number"
        : "Enter a valid mobile number";
    }
  } else if (!isValidE164OrIndianMobile(input.phone)) {
    return country === "IN"
      ? "Enter a valid 10-digit Indian mobile number"
      : "Enter a valid mobile number";
  }
  if (!input.addressLine1.trim()) return "Address line 1 is required";
  if (!input.city.trim()) return "City is required";
  if (!input.state.trim()) {
    return country === "IN" ? "State is required" : "State / region is required";
  }
  if (!isValidPostalCode(country, input.pincode)) {
    return country === "IN"
      ? "Enter a valid 6-digit PIN code"
      : "Enter a valid postal code";
  }
  return null;
}
