"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { RequireRole } from "@/components/require-role";
import { useAuth } from "@/components/auth-provider";
import { useToast } from "@/components/toast";
import { SectionLoader } from "@/components/loader";
import {
  Button,
  FieldLabel,
  PageHeader,
  Panel,
  PanelHeader,
} from "@/components/ui-kit";
import { ListSearch, ListSelect, CustomerSearchResults } from "@/components/list-controls";
import { Thumb } from "@/components/thumb";
import { DialSelect } from "@/components/dial-select";
import { consoleApi, type ApiProduct } from "@/lib/api";
import { canPermission } from "@/lib/auth";
import { formatINR } from "@/lib/mock-data";
import { orderDetailPath, ROUTES } from "@/lib/routes";
import {
  DEFAULT_PHONE_COUNTRY,
  countryByIso,
  dialOptionsForMarket,
  PHONE_COUNTRIES,
} from "@/lib/phone-countries";
import { unionActiveMarketCountryCodes } from "@/lib/market-countries";
import {
  customerEmailForForm,
  customerMetaLine,
  customerPrimaryLabel,
  customerProfileKey,
} from "@/lib/customer-display";

type DraftLine = {
  key: string;
  productId: string;
  productName: string;
  imageUrl?: string | null;
  size: string;
  quantity: number;
  unitPaise: number;
  available: number;
};

type CustomerHit = {
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string | null;
};

type ShipAddress = {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  countryCode: string;
  type: string;
  isDefault: boolean;
};

type ShipToKey = "manual" | "last_order" | `addr:${string}`;

function splitPhone(phone: string | null | undefined): {
  dial: string;
  national: string;
} {
  const raw = (phone ?? "").trim();
  if (!raw) return { dial: DEFAULT_PHONE_COUNTRY.dial, national: "" };
  const digits = raw.replace(/\D/g, "");
  if (!digits) return { dial: DEFAULT_PHONE_COUNTRY.dial, national: "" };
  const sorted = [...PHONE_COUNTRIES].sort(
    (a, b) => b.dial.length - a.dial.length,
  );
  for (const c of sorted) {
    if (digits.startsWith(c.dial) && digits.length > c.dial.length) {
      return {
        dial: c.dial,
        national: digits.slice(c.dial.length).slice(0, c.maxLen),
      };
    }
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return { dial: "91", national: digits.slice(2) };
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return { dial: "91", national: digits };
  }
  if (raw.startsWith("+")) {
    for (const len of [3, 2, 1]) {
      const dial = digits.slice(0, len);
      const national = digits.slice(len);
      if (national.length >= 6 && national.length <= 12) {
        return { dial, national };
      }
    }
  }
  return {
    dial: DEFAULT_PHONE_COUNTRY.dial,
    national: digits.replace(/^91/, ""),
  };
}

function CreateOrderInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefillEmail = searchParams.get("email")?.trim().toLowerCase() || "";
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = canPermission(user, "orders.write");

  const [productQ, setProductQ] = useState("");
  const [productHits, setProductHits] = useState<ApiProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);

  const [customerQ, setCustomerQ] = useState("");
  const [customerHits, setCustomerHits] = useState<CustomerHit[]>([]);
  const [customerSearching, setCustomerSearching] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerHit | null>(
    null,
  );
  const [loadingCustomer, setLoadingCustomer] = useState(false);

  const [email, setEmail] = useState("");
  const [phoneDial, setPhoneDial] = useState(DEFAULT_PHONE_COUNTRY.dial);
  const [phoneNational, setPhoneNational] = useState("");
  const [activeMarketCountries, setActiveMarketCountries] = useState<string[]>([
    "IN",
  ]);
  const phoneDialOptions = useMemo(
    () => dialOptionsForMarket(activeMarketCountries),
    [activeMarketCountries],
  );
  const [name, setName] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pincode, setPincode] = useState("");
  const [shipCountryCode, setShipCountryCode] = useState("IN");
  const [customerAddresses, setCustomerAddresses] = useState<ShipAddress[]>([]);
  const [lastOrderShip, setLastOrderShip] = useState<ShipAddress | null>(null);
  const [shipToKey, setShipToKey] = useState<ShipToKey>("manual");
  const shipToOptions = useMemo(() => {
    const opts: { value: string; label: string; detail?: string }[] =
      customerAddresses.map((a) => ({
        value: `addr:${a.id}`,
        label: `${a.isDefault ? "Default · " : ""}${a.type || "Address"} · ${a.countryCode} · ${a.city}`,
        detail: [a.line1, a.pincode].filter(Boolean).join(" · "),
      }));
    if (lastOrderShip?.line1) {
      opts.push({
        value: "last_order",
        label: `Last order · ${lastOrderShip.city}`,
        detail: `${lastOrderShip.line1}${lastOrderShip.pincode ? ` · ${lastOrderShip.pincode}` : ""}`,
      });
    }
    opts.push({ value: "manual", label: "Enter manually" });
    return opts;
  }, [customerAddresses, lastOrderShip]);
  const [notes, setNotes] = useState("");
  const [couponCode, setCouponCode] = useState("");

  const [markPaidNow, setMarkPaidNow] = useState(false);
  const [sendPayLink, setSendPayLink] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState("manual");
  const [paymentReference, setPaymentReference] = useState("");
  const [busy, setBusy] = useState(false);

  function clearShippingFields() {
    setName("");
    setLine1("");
    setLine2("");
    setCity("");
    setState("");
    setPincode("");
    setShipCountryCode("IN");
    setPhoneDial(DEFAULT_PHONE_COUNTRY.dial);
    setPhoneNational("");
  }

  function applyShipAddress(addr: ShipAddress) {
    if (addr.fullName) setName(addr.fullName);
    setLine1(addr.line1);
    setLine2(addr.line2 ?? "");
    setCity(addr.city);
    setState(addr.state);
    setPincode(addr.pincode);
    const cc = (addr.countryCode || "IN").toUpperCase();
    setShipCountryCode(cc);
    const fromPhone = splitPhone(addr.phone);
    setPhoneDial(fromPhone.dial);
    setPhoneNational(fromPhone.national);
    const byCountry = countryByIso(cc);
    if (byCountry && !addr.phone) {
      setPhoneDial(byCountry.dial);
    }
  }

  useEffect(() => {
    void consoleApi
      .listMarketsPublic()
      .then((markets) => {
        const codes = unionActiveMarketCountryCodes(markets);
        setActiveMarketCountries(codes.length ? codes : ["IN"]);
      })
      .catch(() => setActiveMarketCountries(["IN"]));
  }, []);

  useEffect(() => {
    if (
      phoneDialOptions.length &&
      !phoneDialOptions.some((o) => o.value === phoneDial)
    ) {
      setPhoneDial(phoneDialOptions[0].value);
    }
  }, [phoneDialOptions, phoneDial]);

  useEffect(() => {
    if (!productQ.trim()) {
      setProductHits([]);
      return;
    }
    const t = setTimeout(() => {
      setSearching(true);
      void consoleApi
        .listProducts({ q: productQ.trim(), pageSize: 12, status: "PUBLISHED" })
        .then((res) => setProductHits(res.items))
        .catch(() => setProductHits([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [productQ]);

  useEffect(() => {
    if (selectedCustomer || !customerQ.trim()) {
      setCustomerHits([]);
      return;
    }
    const t = setTimeout(() => {
      setCustomerSearching(true);
      void consoleApi
        .listCustomers({ q: customerQ.trim(), pageSize: 8, sort: "recent" })
        .then((res) => setCustomerHits(res.items))
        .catch(() => setCustomerHits([]))
        .finally(() => setCustomerSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [customerQ, selectedCustomer]);

  async function applyCustomer(c: CustomerHit) {
    setSelectedCustomer(c);
    setCustomerQ("");
    setCustomerHits([]);
    setEmail(customerEmailForForm(c));
    if (c.name) setName(c.name);
    const fromList = splitPhone(c.phone);
    setPhoneDial(fromList.dial);
    setPhoneNational(fromList.national);
    setCustomerAddresses([]);
    setLastOrderShip(null);
    setShipToKey("manual");

    setLoadingCustomer(true);
    try {
      const detail = await consoleApi.getCustomer(customerProfileKey(c));
      if (detail.verifiedEmail) setEmail(detail.verifiedEmail);
      else if (detail.email && detail.email.includes("@")) setEmail(detail.email);
      if (detail.name) setName(detail.name);
      if (detail.verifiedPhone) {
        const parsed = splitPhone(detail.verifiedPhone);
        setPhoneDial(parsed.dial);
        setPhoneNational(parsed.national);
      }
      const addrs: ShipAddress[] = (detail.addresses ?? []).map((a) => ({
        id: a.id,
        fullName: a.fullName,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
        countryCode: a.countryCode || "IN",
        type: a.type,
        isDefault: a.isDefault,
      }));
      setCustomerAddresses(addrs);

      let last: ShipAddress | null = null;
      const lastOrderId = detail.orders[0]?.id;
      if (lastOrderId) {
        const order = await consoleApi.getOrder(lastOrderId);
        const s = order.shipping;
        last = {
          id: `last-${order.id}`,
          fullName: s.name || detail.name || c.name || "",
          phone: order.phone || detail.verifiedPhone || c.phone || "",
          line1: s.line1 || "",
          line2: s.line2 ?? null,
          city: s.city || "",
          state: s.state || "",
          pincode: s.pincode || "",
          countryCode: "IN",
          type: "Last order",
          isDefault: false,
        };
        setLastOrderShip(last);
      } else {
        setLastOrderShip(null);
      }

      const defaultAddr = addrs.find((a) => a.isDefault) ?? addrs[0];
      if (defaultAddr) {
        setShipToKey(`addr:${defaultAddr.id}`);
        applyShipAddress(defaultAddr);
      } else if (last && last.line1) {
        setShipToKey("last_order");
        applyShipAddress(last);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingCustomer(false);
    }
  }

  function onShipToChange(key: ShipToKey) {
    setShipToKey(key);
    if (key === "manual") return;
    if (key === "last_order" && lastOrderShip) {
      applyShipAddress(lastOrderShip);
      return;
    }
    if (key.startsWith("addr:")) {
      const id = key.slice(5);
      const hit = customerAddresses.find((a) => a.id === id);
      if (hit) applyShipAddress(hit);
    }
  }

  function clearCustomer() {
    setSelectedCustomer(null);
    setCustomerQ("");
    setCustomerHits([]);
    setEmail("");
    setCustomerAddresses([]);
    setLastOrderShip(null);
    setShipToKey("manual");
    clearShippingFields();
  }

  function resetForm() {
    clearCustomer();
    setLines([]);
    setProductQ("");
    setProductHits([]);
    setNotes("");
    setCouponCode("");
    setMarkPaidNow(false);
    setSendPayLink(true);
    setPaymentMethod("manual");
    setPaymentReference("");
  }

  function softDeselectCustomer() {
    if (!selectedCustomer) return;
    setSelectedCustomer(null);
    setCustomerAddresses([]);
    setLastOrderShip(null);
    setShipToKey("manual");
  }

  function onEmailEdited(next: string) {
    setEmail(next);
    if (selectedCustomer) {
      softDeselectCustomer();
      setName("");
      setLine1("");
      setLine2("");
      setCity("");
      setState("");
      setPincode("");
      setShipCountryCode("IN");
      setPhoneDial(DEFAULT_PHONE_COUNTRY.dial);
      setPhoneNational("");
    }
  }

  useEffect(() => {
    if (!prefillEmail || selectedCustomer) return;
    let cancelled = false;
    void (async () => {
      setLoadingCustomer(true);
      try {
        const res = await consoleApi.listCustomers({
          q: prefillEmail,
          pageSize: 5,
          sort: "recent",
        });
        const hit =
          res.items.find((c) => c.email.toLowerCase() === prefillEmail) ??
          res.items[0];
        if (hit && !cancelled) {
          await applyCustomer(hit);
          return;
        }
        if (!cancelled) setEmail(prefillEmail);
      } catch {
        if (!cancelled) setEmail(prefillEmail);
      } finally {
        if (!cancelled) setLoadingCustomer(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillEmail]);

  const subtotalPaise = useMemo(
    () => lines.reduce((s, l) => s + l.unitPaise * l.quantity, 0),
    [lines],
  );

  function addVariant(p: ApiProduct, size: string) {
    const v = p.variants.find((x) => x.size === size);
    if (!v) return;
    const available = Math.max(0, v.onHand - v.reserved);
    if (available < 1) {
      toast.error(`${p.name} · ${size} is out of stock`);
      return;
    }
    const key = `${p.id}::${size}`;
    setLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        if (existing.quantity >= available) {
          toast.error("Not enough stock for that size");
          return prev;
        }
        return prev.map((l) =>
          l.key === key ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          key,
          productId: p.id,
          productName: p.name,
          imageUrl: p.images[0]?.url,
          size,
          quantity: 1,
          unitPaise: p.pricePaise,
          available,
        },
      ];
    });
    setProductQ("");
    setProductHits([]);
  }

  async function submit() {
    if (!canWrite) return;
    if (!lines.length) {
      toast.error("Add at least one product");
      return;
    }
    const nationalDigits = phoneNational.replace(/\D/g, "");
    const dialDigits = phoneDial.replace(/\D/g, "");
    if (!email.trim() || !dialDigits || !nationalDigits || !name.trim() || !line1.trim()) {
      toast.error("Customer email, phone, name, and address are required");
      return;
    }
    if (dialDigits === "91" && !/^[6-9]\d{9}$/.test(nationalDigits)) {
      toast.error("Enter a valid 10-digit Indian mobile");
      return;
    }
    const dialOpt = phoneDialOptions.find((o) => o.value === dialDigits);
    const maxLen = dialOpt?.maxLen ?? 15;
    if (
      dialDigits !== "91" &&
      (nationalDigits.length < 6 || nationalDigits.length > maxLen)
    ) {
      toast.error(`Enter a valid phone number (up to ${maxLen} digits)`);
      return;
    }
    if (shipCountryCode === "IN" && !/^[1-9]\d{5}$/.test(pincode.trim())) {
      toast.error("Enter a valid 6-digit Indian PIN");
      return;
    }
    if (
      shipCountryCode !== "IN" &&
      (pincode.trim().length < 3 || pincode.trim().length > 12)
    ) {
      toast.error("Enter a valid postal / ZIP code");
      return;
    }
    const phoneE164 = `+${dialDigits}${nationalDigits}`;
    setBusy(true);
    try {
      const res = await consoleApi.createStaffOrder({
        items: lines.map((l) => ({
          productId: l.productId,
          size: l.size,
          quantity: l.quantity,
          unitPaise: l.unitPaise,
        })),
        email: email.trim(),
        phone: phoneE164,
        shipping: {
          name: name.trim(),
          line1: line1.trim(),
          line2: line2.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          countryCode: shipCountryCode || undefined,
        },
        couponCode: couponCode.trim() || undefined,
        notes: notes.trim() || undefined,
        markPaidImmediately: markPaidNow,
        paymentMethod: markPaidNow ? paymentMethod : undefined,
        paymentReference: markPaidNow
          ? paymentReference.trim() || undefined
          : undefined,
        createPaymentLink: !markPaidNow && sendPayLink,
      });
      if (res.paymentLinkUrl) {
        toast.success("Order created · pay link sent");
      } else if (markPaidNow) {
        toast.success("Order created and marked paid");
      } else {
        toast.success("Order created · awaiting payment");
      }
      router.push(orderDetailPath(res.order.id));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RequireRole roles={["OWNER", "ADMIN", "OPS"]} permission="orders.write">
      <div className="animate-fade-up">
        <PageHeader
          title="Create order"
          description="Staff draft — phone / WhatsApp sales. Mark paid now or send a Razorpay pay link."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={resetForm}>
                Reset form
              </Button>
              <Link href={ROUTES.orders}>
                <Button size="sm" variant="secondary">
                  Back to orders
                </Button>
              </Link>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <Panel>
              <PanelHeader title="Products" />
              <ListSearch
                value={productQ}
                onChange={setProductQ}
                placeholder="Search published products…"
              />
              {searching ? (
                <p className="mt-2 text-xs text-muted">Searching…</p>
              ) : null}
              {productHits.length > 0 ? (
                <ul className="mt-2 max-h-56 overflow-y-auto rounded-[8px] border border-line">
                  {productHits.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center gap-2 border-b border-line px-2.5 py-2 last:border-0"
                    >
                      <Thumb
                        src={p.images[0]?.url}
                        alt=""
                        className="h-10 w-8"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="text-[11px] text-muted">
                          {formatINR(p.pricePaise / 100)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {p.variants.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            className="rounded-[6px] border border-line px-2 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
                            disabled={v.onHand - v.reserved < 1}
                            onClick={() => addVariant(p, v.size)}
                          >
                            {v.size}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}

              {lines.length === 0 ? (
                <p className="mt-4 text-xs text-muted">
                  No lines yet — search and add sizes.
                </p>
              ) : (
                <table className="console-table mt-4">
                  <thead>
                    <tr>
                      <th />
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Unit ₹</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.key}>
                        <td className="w-12">
                          <Thumb
                            src={l.imageUrl}
                            alt=""
                            className="h-10 w-8"
                          />
                        </td>
                        <td>
                          <p className="font-medium">{l.productName}</p>
                          <p className="text-[11px] text-muted">{l.size}</p>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            max={l.available}
                            className="field h-8 w-16"
                            value={l.quantity}
                            onChange={(e) => {
                              const q = Math.max(
                                1,
                                Math.min(
                                  l.available,
                                  Number(e.target.value) || 1,
                                ),
                              );
                              setLines((prev) =>
                                prev.map((x) =>
                                  x.key === l.key ? { ...x, quantity: q } : x,
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            className="field h-8 w-24"
                            value={Math.round(l.unitPaise / 100)}
                            onChange={(e) => {
                              const rupees = Math.max(
                                1,
                                Number(e.target.value) || 1,
                              );
                              setLines((prev) =>
                                prev.map((x) =>
                                  x.key === l.key
                                    ? { ...x, unitPaise: rupees * 100 }
                                    : x,
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-xs text-[var(--danger)]"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((x) => x.key !== l.key),
                              )
                            }
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="mt-3 flex justify-between border-t border-line pt-3 text-sm font-medium">
                <span>Subtotal</span>
                <span className="tabular-nums">
                  {formatINR(subtotalPaise / 100)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted">
                Shipping is calculated from PIN + warehouse allocation on create.
              </p>
            </Panel>
          </div>

          <div className="space-y-3 lg:col-span-5">
            <Panel>
              <PanelHeader title="Customer & shipping" />
              <div className="space-y-3">
                <div>
                  <FieldLabel>Find customer</FieldLabel>
                  {selectedCustomer ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-[8px] border border-line bg-[var(--paper-deep)]/40 px-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {customerPrimaryLabel(selectedCustomer)}
                        </p>
                        <p className="truncate text-[11px] text-muted">
                          {customerMetaLine(selectedCustomer)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="shrink-0"
                        onClick={clearCustomer}
                      >
                        Clear customer
                      </Button>
                    </div>
                  ) : (
                    <>
                      <ListSearch
                        value={customerQ}
                        onChange={setCustomerQ}
                        placeholder="Search by email, phone, or name…"
                      />
                      {customerSearching ? (
                        <p className="mt-1 text-xs text-muted">Searching…</p>
                      ) : null}
                      <CustomerSearchResults
                        items={customerHits}
                        primaryLabel={customerPrimaryLabel}
                        metaLine={customerMetaLine}
                        onSelect={(c) => void applyCustomer(c)}
                      />
                      {customerQ.trim() &&
                      !customerSearching &&
                      customerHits.length === 0 ? (
                        <p className="mt-1 text-[11px] text-muted">
                          No matches in your customer database — enter details
                          manually below.
                        </p>
                      ) : null}
                    </>
                  )}
                  {loadingCustomer ? (
                    <p className="mt-1 text-xs text-muted">
                      Loading saved addresses…
                    </p>
                  ) : null}
                </div>

                {(customerAddresses.length > 0 || lastOrderShip?.line1) &&
                selectedCustomer ? (
                  <div className="block">
                    <FieldLabel>Ship to</FieldLabel>
                    <ListSelect
                      className="mt-1 w-full"
                      value={shipToKey}
                      onChange={(v) => onShipToChange(v as ShipToKey)}
                      options={shipToOptions}
                    />
                  </div>
                ) : null}

                <p className="text-[11px] text-muted">
                  Or enter customer details manually.
                </p>

                <label className="block">
                  <FieldLabel required>Email</FieldLabel>
                  <input
                    className="field mt-1"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      onEmailEdited(e.target.value);
                    }}
                    placeholder="customer@email.com"
                  />
                </label>
                <label className="block">
                  <FieldLabel required>Phone</FieldLabel>
                  <div className="field mt-1 flex h-9 items-stretch overflow-hidden p-0">
                    <div className="flex shrink-0 items-center border-r border-line/60">
                      <DialSelect
                        value={phoneDial}
                        options={phoneDialOptions}
                        onChange={(dial) => {
                          setPhoneDial(dial);
                          softDeselectCustomer();
                          const opt = phoneDialOptions.find(
                            (o) => o.value === dial,
                          );
                          if (opt?.iso) setShipCountryCode(opt.iso);
                        }}
                      />
                    </div>
                    <input
                      className="min-w-0 flex-1 border-0 bg-transparent px-3 text-[0.8125rem] outline-none"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={phoneNational}
                      onChange={(e) => {
                        setPhoneNational(
                          e.target.value.replace(/[^\d\s]/g, ""),
                        );
                        softDeselectCustomer();
                      }}
                      placeholder="Mobile number"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    Country codes from active Ship-to markets (
                    {activeMarketCountries.join(", ")}). Saved as +
                    {phoneDial || "…"}
                    {phoneNational.replace(/\D/g, "") || "…"}
                  </p>
                </label>
                <label className="block">
                  <FieldLabel required>Full name</FieldLabel>
                  <input
                    className="field mt-1"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="block">
                  <FieldLabel required>Address line 1</FieldLabel>
                  <input
                    className="field mt-1"
                    value={line1}
                    onChange={(e) => setLine1(e.target.value)}
                  />
                </label>
                <label className="block">
                  <FieldLabel>Address line 2</FieldLabel>
                  <input
                    className="field mt-1"
                    value={line2}
                    onChange={(e) => setLine2(e.target.value)}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <FieldLabel required>City</FieldLabel>
                    <input
                      className="field mt-1"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <FieldLabel required>State</FieldLabel>
                    <input
                      className="field mt-1"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                    />
                  </label>
                </div>
                <label className="block">
                  <FieldLabel required>PIN code</FieldLabel>
                  <input
                    className="field mt-1"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="6 digits"
                  />
                </label>
                <label className="block">
                  <FieldLabel>Coupon</FieldLabel>
                  <input
                    className="field mt-1"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                  />
                </label>
                <label className="block">
                  <FieldLabel>Staff notes</FieldLabel>
                  <textarea
                    className="field mt-1 min-h-[72px] text-xs"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="WhatsApp order, replacement, etc."
                  />
                </label>
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Payment" />
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={markPaidNow}
                  onChange={(e) => {
                    setMarkPaidNow(e.target.checked);
                    if (e.target.checked) setSendPayLink(false);
                  }}
                />
                <span>
                  <span className="font-medium">Mark as paid now</span>
                  <span className="mt-0.5 block text-xs text-muted">
                    Cash / UPI / bank already received — skips unpaid queue.
                  </span>
                </span>
              </label>

              {markPaidNow ? (
                <div className="mt-3 space-y-2">
                  <label className="block">
                    <FieldLabel>Method</FieldLabel>
                    <select
                      className="field mt-1"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      <option value="manual">Manual / other</option>
                      <option value="upi_offline">UPI (offline)</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="cash">Cash</option>
                    </select>
                  </label>
                  <label className="block">
                    <FieldLabel>Reference (UTR / note)</FieldLabel>
                    <input
                      className="field mt-1"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                    />
                  </label>
                </div>
              ) : (
                <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={sendPayLink}
                    onChange={(e) => setSendPayLink(e.target.checked)}
                  />
                  <span>
                    <span className="font-medium">Send Razorpay pay link</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      Email + SMS via Razorpay Payment Link when configured.
                    </span>
                  </span>
                </label>
              )}

              <Button
                className="mt-4 w-full"
                loading={busy}
                disabled={!canWrite}
                onClick={() => void submit()}
              >
                {markPaidNow ? "Create & mark paid" : "Create order"}
              </Button>
            </Panel>
          </div>
        </div>
      </div>
    </RequireRole>
  );
}

export default function CreateOrderPage() {
  return (
    <Suspense
      fallback={<SectionLoader label="Loading create order…" minHeightClass="min-h-[50vh]" />}
    >
      <CreateOrderInner />
    </Suspense>
  );
}
