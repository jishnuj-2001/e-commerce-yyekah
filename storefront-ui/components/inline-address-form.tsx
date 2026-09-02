"use client";

import { useEffect, useState } from "react";
import PhoneField, {
  DEFAULT_PHONE_COUNTRY,
  splitPhoneE164,
} from "@/components/phone-field";
import { BusyContent } from "@/components/loader";
import { saveAddress, type CustomerAddress } from "@/lib/customer-api";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/components/toast-host";
import {
  addressFormError,
  digitsOnly,
  normalizeMobileE164,
  postalCodeLabel,
} from "@/lib/validation";
import { isMarketsEnabled, marketPrimaryCountry } from "@/lib/markets";
import { useMarketStore } from "@/store/market";
import { countryByIso, countryName } from "@/lib/phone-countries";

const emptyAddress = (): Omit<CustomerAddress, "id"> => ({
  fullName: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
  countryCode: "IN",
  type: "Home",
  isDefault: false,
});

type Props = {
  onSaved: (address: CustomerAddress) => void;
  onCancel?: () => void;
  /** Pre-fill delivery contact from account phone */
  accountPhone?: string | null;
  /** First address should default to shipping default */
  makeDefault?: boolean;
  submitLabel?: string;
  /** Edit existing address */
  initial?: Partial<CustomerAddress> & { id?: string };
  /** plain = no outer card chrome (for modals) */
  variant?: "card" | "plain";
};

export default function InlineAddressForm({
  onSaved,
  onCancel,
  accountPhone,
  makeDefault = false,
  submitLabel = "Save and use this address",
  initial,
  variant = "card",
}: Props) {
  const refresh = useAuthStore((s) => s.refresh);
  const market = useMarketStore((s) => s.market);
  const marketCountries = (
    isMarketsEnabled() && market?.countryCodes?.length
      ? market.countryCodes
      : ["IN"]
  ).map((c) => c.toUpperCase());
  const defaultCountry =
    (initial?.countryCode || "").toUpperCase() ||
    marketPrimaryCountry(market) ||
    "IN";
  const [formCountry, setFormCountry] = useState(() => {
    const start = defaultCountry;
    return marketCountries.includes(start) ? start : marketCountries[0] || "IN";
  });
  const countryCode = formCountry;
  const pinLabel = postalCodeLabel(countryCode);
  const stateLabel = countryCode === "IN" ? "State" : "State / region";
  const [addrForm, setAddrForm] = useState(() => {
    if (!initial) return { ...emptyAddress(), countryCode: formCountry };
    return {
      fullName: initial.fullName || "",
      phone: "",
      addressLine1: initial.addressLine1 || "",
      addressLine2: initial.addressLine2 || "",
      city: initial.city || "",
      state: initial.state || "",
      pincode: initial.pincode || "",
      countryCode: formCountry,
      type: initial.type || "Home",
      isDefault: Boolean(initial.isDefault),
    } satisfies Omit<CustomerAddress, "id">;
  });
  const [addrPhoneDial, setAddrPhoneDial] = useState(() => {
    if (initial?.phone) return splitPhoneE164(initial.phone).dial;
    const primary = countryByIso(formCountry);
    return primary?.dial ?? DEFAULT_PHONE_COUNTRY.dial;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial?.phone) {
      const split = splitPhoneE164(initial.phone);
      setAddrPhoneDial(split.dial);
      setAddrForm((f) => ({ ...f, phone: split.national }));
      return;
    }
    if (!accountPhone || addrForm.phone) return;
    const split = splitPhoneE164(accountPhone);
    setAddrPhoneDial(split.dial);
    setAddrForm((f) => ({ ...f, phone: split.national }));
  }, [accountPhone, initial?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (initial?.phone || accountPhone) return;
    const primary = countryByIso(countryCode);
    if (primary?.dial) setAddrPhoneDial(primary.dial);
  }, [countryCode, initial?.phone, accountPhone]);

  useEffect(() => {
    if (makeDefault) {
      setAddrForm((f) => ({ ...f, isDefault: true }));
    }
  }, [makeDefault]);

  function onCountryChange(next: string) {
    const cc = next.toUpperCase();
    setFormCountry(cc);
    setAddrForm((f) => ({ ...f, countryCode: cc, pincode: "" }));
    const dial = countryByIso(cc)?.dial;
    if (dial && !initial?.phone && !accountPhone) {
      setAddrPhoneDial(dial);
      setAddrForm((f) => ({ ...f, phone: "", countryCode: cc, pincode: "" }));
    }
    setError(null);
  }

  async function submit() {
    const err = addressFormError({
      ...addrForm,
      phoneDial: addrPhoneDial,
      countryCode,
    });
    if (err) {
      setError(err);
      toast(err, "error");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveAddress({
        ...addrForm,
        id: initial?.id,
        fullName: addrForm.fullName.trim(),
        phone: normalizeMobileE164(addrPhoneDial, addrForm.phone),
        addressLine1: addrForm.addressLine1.trim(),
        addressLine2: addrForm.addressLine2?.trim() || "",
        city: addrForm.city.trim(),
        state: addrForm.state.trim(),
        countryCode,
        pincode:
          countryCode === "IN"
            ? digitsOnly(addrForm.pincode).slice(0, 6)
            : addrForm.pincode.trim().toUpperCase().slice(0, 12),
        isDefault: makeDefault || addrForm.isDefault,
      });
      await refresh();
      toast("Address saved");
      onSaved(saved);
    } catch (e) {
      const msg = (e as Error).message;
      setError(msg);
      toast(msg, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={
        variant === "plain"
          ? "space-y-3"
          : "space-y-3 border border-line bg-paper-muted/20 p-4 md:p-5"
      }
    >
      <label className="block">
        <span className="field-label">Country</span>
        {marketCountries.length > 1 ? (
          <select
            className="input-field"
            value={countryCode}
            onChange={(e) => onCountryChange(e.target.value)}
          >
            {marketCountries.map((cc) => (
              <option key={cc} value={cc}>
                {countryName(cc)}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="input-field"
            value={countryName(countryCode)}
            readOnly
            disabled
          />
        )}
      </label>
      <label className="block">
        <span className="field-label">Full name</span>
        <input
          className="input-field"
          placeholder="Full name"
          value={addrForm.fullName}
          onChange={(e) => {
            setAddrForm((f) => ({ ...f, fullName: e.target.value }));
            setError(null);
          }}
        />
      </label>
      <label className="block">
        <span className="field-label">Mobile</span>
        <PhoneField
          dial={addrPhoneDial}
          national={addrForm.phone}
          preferredCountryCodes={[countryCode]}
          onDialChange={(d) => {
            setAddrPhoneDial(d);
            setAddrForm((f) => ({ ...f, phone: "" }));
            setError(null);
          }}
          onNationalChange={(n) => {
            setAddrForm((f) => ({ ...f, phone: n }));
            setError(null);
          }}
        />
      </label>
      <label className="block">
        <span className="field-label">Address line 1</span>
        <input
          className="input-field"
          placeholder="House / street"
          value={addrForm.addressLine1}
          onChange={(e) => {
            setAddrForm((f) => ({ ...f, addressLine1: e.target.value }));
            setError(null);
          }}
        />
      </label>
      <label className="block">
        <span className="field-label">Address line 2</span>
        <input
          className="input-field"
          placeholder="Landmark (optional)"
          value={addrForm.addressLine2 || ""}
          onChange={(e) => {
            setAddrForm((f) => ({ ...f, addressLine2: e.target.value }));
            setError(null);
          }}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="field-label">City</span>
          <input
            className="input-field"
            placeholder="City"
            value={addrForm.city}
            onChange={(e) => {
              setAddrForm((f) => ({ ...f, city: e.target.value }));
              setError(null);
            }}
          />
        </label>
        <label className="block">
          <span className="field-label">{stateLabel}</span>
          <input
            className="input-field"
            placeholder={stateLabel}
            value={addrForm.state}
            onChange={(e) => {
              setAddrForm((f) => ({ ...f, state: e.target.value }));
              setError(null);
            }}
          />
        </label>
      </div>
      <label className="block">
        <span className="field-label">{pinLabel}</span>
        <input
          className="input-field"
          placeholder={countryCode === "IN" ? "6-digit PIN" : "Postal code"}
          value={addrForm.pincode}
          onChange={(e) => {
            const next =
              countryCode === "IN"
                ? digitsOnly(e.target.value).slice(0, 6)
                : e.target.value.toUpperCase().slice(0, 12);
            setAddrForm((f) => ({
              ...f,
              pincode: next,
            }));
            setError(null);
          }}
          inputMode={countryCode === "IN" ? "numeric" : "text"}
          maxLength={countryCode === "IN" ? 6 : 12}
        />
      </label>
      {!makeDefault ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={addrForm.isDefault}
            onChange={(e) =>
              setAddrForm((f) => ({ ...f, isDefault: e.target.checked }))
            }
          />
          Save as default shipping address
        </label>
      ) : null}
      {error ? <p className="text-sm text-ink">{error}</p> : null}
      <div
        className={`flex flex-wrap gap-3 pt-1 ${
          variant === "plain" ? "justify-center" : ""
        }`}
      >
        <button
          type="button"
          className={
            variant === "plain"
              ? "btn-modal-primary"
              : "btn-primary flex-1 disabled:opacity-70 sm:flex-none"
          }
          disabled={saving}
          onClick={() => void submit()}
        >
          <BusyContent busy={saving} tone="light">
            {submitLabel}
          </BusyContent>
        </button>
        {onCancel ? (
          <button
            type="button"
            className="text-xs font-medium text-muted hover:text-ink"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}
