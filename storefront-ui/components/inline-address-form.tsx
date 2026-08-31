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
} from "@/lib/validation";

const emptyAddress = (): Omit<CustomerAddress, "id"> => ({
  fullName: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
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
  const [addrForm, setAddrForm] = useState(() => {
    if (!initial) return emptyAddress();
    return {
      fullName: initial.fullName || "",
      phone: "",
      addressLine1: initial.addressLine1 || "",
      addressLine2: initial.addressLine2 || "",
      city: initial.city || "",
      state: initial.state || "",
      pincode: initial.pincode || "",
      type: initial.type || "Home",
      isDefault: Boolean(initial.isDefault),
    } satisfies Omit<CustomerAddress, "id">;
  });
  const [addrPhoneDial, setAddrPhoneDial] = useState(() => {
    if (initial?.phone) return splitPhoneE164(initial.phone).dial;
    return DEFAULT_PHONE_COUNTRY.dial;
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
    if (makeDefault) {
      setAddrForm((f) => ({ ...f, isDefault: true }));
    }
  }, [makeDefault]);

  async function submit() {
    const err = addressFormError({
      ...addrForm,
      phoneDial: addrPhoneDial,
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
        pincode: digitsOnly(addrForm.pincode),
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
          <span className="field-label">State</span>
          <input
            className="input-field"
            placeholder="State"
            value={addrForm.state}
            onChange={(e) => {
              setAddrForm((f) => ({ ...f, state: e.target.value }));
              setError(null);
            }}
          />
        </label>
      </div>
      <label className="block">
        <span className="field-label">PIN code</span>
        <input
          className="input-field"
          placeholder="6-digit PIN"
          value={addrForm.pincode}
          onChange={(e) => {
            setAddrForm((f) => ({
              ...f,
              pincode: digitsOnly(e.target.value).slice(0, 6),
            }));
            setError(null);
          }}
          inputMode="numeric"
          maxLength={6}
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
