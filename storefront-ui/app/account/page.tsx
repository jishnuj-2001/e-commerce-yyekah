"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import {
  cancelReturnTicket,
  deleteAddress,
  fetchMyOrders,
  fetchMySupportTickets,
  requestContactOtp,
  saveAddress,
  updateMe,
  verifyContactOtp,
  type CustomerAddress,
  type CustomerOrder,
  type SupportTicket,
} from "@/lib/customer-api";
import { getRefundCopy, getOrderFulfillmentCopy } from "@/lib/mock-tracking";
import { formatINR } from "@/lib/format";
import { canTrackOrder } from "@/lib/order-actions";
import {
  hasVerifiedEmail,
  profileAddEmailHref,
} from "@/lib/contact";
import {
  addressFormError,
  digitsOnly,
  isValidEmail,
  isValidMobileForDial,
  normalizeMobileE164,
} from "@/lib/validation";
import { AccountPageSkeleton, OrdersListSkeleton } from "@/components/skeletons";
import { BusyContent } from "@/components/loader";
import { toast } from "@/components/toast-host";
import OrderActionsPanel from "@/components/order-actions-panel";
import { useRequireAccount } from "@/lib/use-require-account";
import PhoneField, {
  DEFAULT_PHONE_COUNTRY,
  composePhoneE164,
  splitPhoneE164,
} from "@/components/phone-field";

type Tab = "orders" | "profile" | "addresses" | "support";
const OTP_LEN = 6;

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

function statusTone(status: string, override?: "neutral" | "progress" | "done" | "muted") {
  if (override === "done") return "bg-sage/15 text-sage";
  if (override === "progress") return "bg-terracotta/10 text-terracotta";
  if (override === "muted") return "bg-ink/10 text-muted";
  if (override === "neutral") return "bg-cream-muted text-ink/70";
  if (status === "DELIVERED") return "bg-sage/15 text-sage";
  if (status === "SHIPPED" || status === "PACKED") return "bg-terracotta/10 text-terracotta";
  if (status === "CANCELLED" || status === "FAILED_PAYMENT") return "bg-ink/10 text-muted";
  return "bg-cream-muted text-ink/70";
}

function OrderCard({
  order,
  onAction,
}: {
  order: CustomerOrder;
  onAction?: () => void;
}) {
  const copy = getOrderFulfillmentCopy(order);
  const placed = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
  const showTrack = canTrackOrder(order.status);
  const failedPacks =
    order.packs?.filter(
      (p) => p.status === "EXCEPTION" || p.status === "CANCELLED",
    ).length ?? 0;
  const refund = getRefundCopy(order.refundStatus);
  const refundAmt =
    order.refundAmountPaise != null
      ? formatINR(order.refundAmountPaise / 100)
      : null;

  return (
    <div className="group border border-line bg-white transition duration-300 hover:border-terracotta hover:shadow-card">
      <Link href={`/account/orders/${order.orderNumber}`} className="block">
        <div className="flex gap-3 p-4 sm:gap-4 sm:p-5">
          <div className="flex shrink-0 -space-x-2">
            {order.items.slice(0, 3).map((item, i) => (
              <div
                key={`${item.productName}-${i}`}
                className="relative h-16 w-12 overflow-hidden border border-cream bg-cream-muted transition duration-300 group-hover:border-terracotta/30 sm:h-[4.5rem] sm:w-14"
                style={{ zIndex: 3 - i }}
              >
                {item.imageUrl ? (
                  <Image
                    src={item.imageUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="56px"
                  />
                ) : null}
              </div>
            ))}
            {order.items.length > 3 ? (
              <div
                className="relative flex h-16 w-12 items-center justify-center border border-line bg-cream-muted text-[10px] text-muted sm:h-[4.5rem] sm:w-14"
                style={{ zIndex: 0 }}
              >
                +{order.items.length - 3}
              </div>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <p className="truncate font-sans text-sm font-medium tracking-wide text-ink sm:text-[15px]">
                  #{order.orderNumber}
                </p>
                {placed ? (
                  <p className="mt-0.5 text-xs text-muted">Placed {placed}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span
                className={`inline-flex shrink-0 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] ${statusTone(order.status, copy.tone)}`}
              >
                {copy.label}
              </span>
              {refund ? (
                  <span
                    className={`inline-flex shrink-0 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.14em] ${
                      refund.tone === "done"
                        ? "bg-sage/15 text-sage"
                        : "bg-terracotta/10 text-terracotta"
                    }`}
                  >
                    {refund.label}
                    {refundAmt ? ` · ${refundAmt}` : ""}
                  </span>
              ) : null}
            </div>
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-ink/70">
              {order.items.map((i) => i.productName).join(" · ")}
            </p>
            {(order.packs?.length ?? 0) > 1 ? (
              <p className="mt-2 text-xs text-muted">
                Ships in {order.packs!.length} separate packs
                {failedPacks > 0
                  ? ` · ${failedPacks} couldn’t ship`
                  : ""}
              </p>
            ) : (order.trackingNumber || order.courier) && showTrack ? (
              <p className="mt-2 text-xs text-muted">
                {order.courier ? `${order.courier}` : "Tracking"}
                {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="font-serif text-lg text-terracotta">
                {formatINR(order.totalPaise / 100)}
              </p>
              <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-terracotta">
                {showTrack ? "Track order →" : "View details →"}
              </span>
            </div>
          </div>
        </div>
      </Link>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <OrderActionsPanel order={order} compact onAction={onAction} />
      </div>
    </div>
  );
}

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = (searchParams.get("tab") as Tab) || "orders";
  const needEmail = searchParams.get("need") === "email";
  const returnTo = searchParams.get("next");
  const emailSectionRef = useRef<HTMLDivElement>(null);
  const { ready, user, refresh, isLoggedIn } = useAuthStore();
  const openLogin = useUiStore((s) => s.openLogin);
  const requireAccount = useRequireAccount();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [name, setName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [email, setEmail] = useState("");
  const [phoneDial, setPhoneDial] = useState(DEFAULT_PHONE_COUNTRY.dial);
  const [phone, setPhone] = useState("");
  const [addrPhoneDial, setAddrPhoneDial] = useState(DEFAULT_PHONE_COUNTRY.dial);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [addrForm, setAddrForm] = useState(emptyAddress());
  const [editingId, setEditingId] = useState<string | undefined>();
  const [contactOtpChannel, setContactOtpChannel] = useState<
    "email" | "phone" | null
  >(null);
  const [contactOtpDigits, setContactOtpDigits] = useState<string[]>(() =>
    Array(OTP_LEN).fill(""),
  );
  const [contactPending, setContactPending] = useState(false);
  const [announceOptIn, setAnnounceOptIn] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!requireAccount()) return;
    setName(user?.name || "");
    setNameDraft(user?.name || "");
    setEditingName(false);
    setEmail(user?.email || "");
    setAnnounceOptIn(user?.announceEmailOptIn !== false);
    const split = splitPhoneE164(user?.phone);
    setPhoneDial(split.dial);
    setPhone(split.national);
    setContactOtpChannel(null);
    setContactOtpDigits(Array(OTP_LEN).fill(""));
  }, [ready, user, requireAccount]);

  useEffect(() => {
    if (tab !== "profile" || !needEmail) return;
    emailSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [tab, needEmail]);

  useEffect(() => {
    if (tab !== "orders") return;
    if (!requireAccount()) return;
    setLoadingOrders(true);
    fetchMyOrders()
      .then(setOrders)
      .catch(() => toast("Could not load orders", "error"))
      .finally(() => setLoadingOrders(false));
  }, [ready, tab, requireAccount]);

  useEffect(() => {
    if (tab !== "support") return;
    if (!requireAccount()) return;
    setLoadingTickets(true);
    fetchMySupportTickets()
      .then((rows) => {
        setTickets(rows);
        setSelectedTicketId((prev) =>
          prev && rows.some((t) => t.id === prev) ? prev : null,
        );
      })
      .catch(() => toast("Could not load support tickets", "error"))
      .finally(() => setLoadingTickets(false));
  }, [ready, tab, requireAccount]);

  useEffect(() => {
    if (tab !== "support") setSelectedTicketId(null);
  }, [tab]);

  function reloadOrders() {
    fetchMyOrders()
      .then(setOrders)
      .catch(() => toast("Could not refresh orders", "error"));
  }

  useEffect(() => {
    setFormError(null);
  }, [tab]);

  if (!ready) {
    return <AccountPageSkeleton tab={tab} />;
  }

  if (!user) {
    return (
      <div className="py-16 text-center">
        <h1 className="font-serif text-3xl">Sign in to view your account</h1>
        <button className="btn-primary mt-6" onClick={openLogin}>
          Sign in
        </button>
      </div>
    );
  }

  async function saveName() {
    if (!user) return;
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setFormError("Name is required");
      toast("Name is required", "error");
      return;
    }
    setSavingName(true);
    setFormError(null);
    try {
      await updateMe({ name: trimmed });
      await refresh();
      setName(trimmed);
      setEditingName(false);
      toast("Name updated", "success");
    } catch (e) {
      const msg = (e as Error).message;
      setFormError(msg);
      toast(msg, "error");
    } finally {
      setSavingName(false);
    }
  }

  async function saveAnnounceOptIn(checked: boolean) {
    setAnnounceOptIn(checked);
    try {
      await updateMe({ announceEmailOptIn: checked });
      await refresh();
      toast(checked ? "Announcement emails on" : "Announcement emails off", "success");
    } catch (e) {
      setAnnounceOptIn(!checked);
      toast((e as Error).message, "error");
    }
  }

  const emailDirty =
    email.trim().toLowerCase() !== (user.email || "").toLowerCase();
  const phoneE164 = phone.trim()
    ? composePhoneE164(phoneDial, phone)
    : "";
  const phoneDirty = phoneE164 !== (user.phone || "");
  const showEmailVerify =
    isValidEmail(email) && (!user.emailVerified || emailDirty);
  const showPhoneVerify =
    isValidMobileForDial(phoneDial, phone) &&
    (!user.phoneVerified || phoneDirty);

  async function sendContactOtp(channel: "email" | "phone") {
    setFormError(null);
    if (channel === "email") {
      if (!isValidEmail(email)) {
        setFormError("Enter a valid email address");
        toast("Enter a valid email address", "error");
        return;
      }
    } else if (!isValidMobileForDial(phoneDial, phone)) {
      setFormError(
        phoneDial === "91"
          ? "Enter a valid 10-digit Indian mobile number"
          : "Enter a valid mobile number",
      );
      toast("Enter a valid mobile number", "error");
      return;
    }

    setContactPending(true);
    try {
      const res = await requestContactOtp(
        channel === "email"
          ? { email: email.trim() }
          : { phone: normalizeMobileE164(phoneDial, phone) },
      );
      setContactOtpChannel(channel);
      setContactOtpDigits(Array(OTP_LEN).fill(""));
      toast(
        channel === "email"
          ? `OTP emailed to ${res.destination}`
          : `OTP sent to ${res.destination}`,
        "success",
      );
    } catch (e) {
      const msg = (e as Error).message;
      setFormError(msg);
      toast(msg, "error");
    } finally {
      setContactPending(false);
    }
  }

  async function confirmContactOtp(code: string) {
    if (!contactOtpChannel || code.length !== OTP_LEN) return;
    setContactPending(true);
    setFormError(null);
    try {
      await verifyContactOtp({
        ...(contactOtpChannel === "email"
          ? { email: email.trim() }
          : { phone: normalizeMobileE164(phoneDial, phone) }),
        code,
      });
      await refresh();
      setContactOtpChannel(null);
      setContactOtpDigits(Array(OTP_LEN).fill(""));
      toast(
        contactOtpChannel === "email"
          ? "Email verified and added"
          : "Mobile verified and added",
        "success",
      );
      if (contactOtpChannel === "email" && returnTo) {
        router.push(returnTo);
      }
    } catch (e) {
      const msg = (e as Error).message;
      setFormError(msg);
      toast(msg, "error");
      setContactOtpDigits(Array(OTP_LEN).fill(""));
    } finally {
      setContactPending(false);
    }
  }

  async function submitAddress() {
    const err = addressFormError({
      ...addrForm,
      phoneDial: addrPhoneDial,
    });
    if (err) {
      setFormError(err);
      toast(err, "error");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await saveAddress({
        ...addrForm,
        id: editingId,
        fullName: addrForm.fullName.trim(),
        phone: normalizeMobileE164(addrPhoneDial, addrForm.phone),
        addressLine1: addrForm.addressLine1.trim(),
        addressLine2: addrForm.addressLine2?.trim() || "",
        city: addrForm.city.trim(),
        state: addrForm.state.trim(),
        pincode: digitsOnly(addrForm.pincode),
      });
      await refresh();
      setAddrForm(emptyAddress());
      setAddrPhoneDial(DEFAULT_PHONE_COUNTRY.dial);
      setEditingId(undefined);
      toast("Address saved", "success");
    } catch (e) {
      const msg = (e as Error).message;
      setFormError(msg);
      toast(msg, "error");
    } finally {
      setSaving(false);
    }
  }

  const titles: Record<Tab, { eyebrow: string; title: string }> = {
    orders: { eyebrow: "Your pieces", title: "Order history" },
    profile: { eyebrow: "Account", title: "Profile" },
    addresses: { eyebrow: "Delivery", title: "Saved addresses" },
    support: { eyebrow: "Account", title: "Tickets" },
  };

  const header = titles[tab] || titles.orders;

  return (
    <div>
      <header className="mb-8 border-b border-line pb-6">
        <p className="eyebrow">{header.eyebrow}</p>
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-ink md:text-4xl">
          {header.title}
        </h1>
      </header>

      {tab === "orders" && (
        <section key="orders" className="tab-panel space-y-4">
          {loadingOrders ? (
            <OrdersListSkeleton />
          ) : orders.length === 0 ? (
            <div className="border border-line bg-white px-6 py-16 text-center">
              <p className="font-serif text-xl text-ink">No orders yet</p>
              <p className="mt-2 text-sm text-muted">
                When you place an order, it will appear here with tracking updates.
              </p>
              <Link href="/shop" className="btn-primary mt-8 inline-flex">
                Explore the collection
              </Link>
            </div>
          ) : (
            <div className="stagger-children space-y-4">
              {orders.map((o) => (
                <OrderCard key={o.id} order={o} onAction={reloadOrders} />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "profile" && (
        <section
          key="profile"
          className="tab-panel max-w-lg space-y-4 border border-line bg-white p-5 md:p-6"
        >
          {needEmail && !hasVerifiedEmail(user) ? (
            <div className="border border-terracotta/25 bg-terracotta/[0.04] p-4">
              <p className="text-sm text-ink/85">
                Add a verified email for support replies and announcement emails.
                You can keep signing in with mobile.
              </p>
            </div>
          ) : null}
          <div className="block">
            <div className="flex items-center justify-between gap-2">
              <span className="field-label mb-0">Name</span>
              {!editingName ? (
                <button
                  type="button"
                  className="text-[11px] font-medium uppercase tracking-[0.14em] text-terracotta hover:underline"
                  onClick={() => {
                    setNameDraft(name);
                    setEditingName(true);
                    setFormError(null);
                  }}
                >
                  Edit
                </button>
              ) : null}
            </div>
            {editingName ? (
              <div className="mt-1.5 space-y-3">
                <input
                  className="input-field"
                  placeholder="Your name"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setFormError(null);
                  }}
                  autoFocus
                />
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="btn-primary text-[11px] disabled:opacity-70"
                    disabled={savingName}
                    onClick={() => void saveName()}
                  >
                    <BusyContent busy={savingName} tone="light">
                      Save name
                    </BusyContent>
                  </button>
                  <button
                    type="button"
                    className="text-xs font-medium text-muted hover:text-ink"
                    disabled={savingName}
                    onClick={() => {
                      setNameDraft(name);
                      setEditingName(false);
                      setFormError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-sm text-ink">
                {name.trim() || (
                  <span className="text-muted">No name saved yet</span>
                )}
              </p>
            )}
          </div>

          <div ref={emailSectionRef} className="block">
            <div className="flex items-center justify-between gap-2">
              <span className="field-label mb-0">Email</span>
              {user.email && user.emailVerified ? (
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-sage">
                  Verified
                </span>
              ) : null}
            </div>
            <input
              className="input-field mt-1.5"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFormError(null);
                if (contactOtpChannel === "email") {
                  setContactOtpChannel(null);
                }
              }}
              autoComplete="email"
            />
            {showEmailVerify ? (
              <button
                type="button"
                className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-terracotta hover:underline disabled:opacity-60"
                disabled={contactPending}
                onClick={() => void sendContactOtp("email")}
              >
                <BusyContent
                  busy={contactPending}
                  spinnerClassName="h-3 w-3"
                >
                  {contactOtpChannel === "email"
                    ? "Resend OTP"
                    : "Send OTP to verify email"}
                </BusyContent>
              </button>
            ) : null}
          </div>

          <div className="block">
            <div className="flex items-center justify-between gap-2">
              <span className="field-label mb-0">Mobile</span>
              {user.phone && user.phoneVerified ? (
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-sage">
                  Verified
                </span>
              ) : null}
            </div>
            <div className="mt-1.5">
              <PhoneField
                dial={phoneDial}
                national={phone}
                onDialChange={(d) => {
                  setPhoneDial(d);
                  setFormError(null);
                  if (contactOtpChannel === "phone") {
                    setContactOtpChannel(null);
                  }
                }}
                onNationalChange={(n) => {
                  setPhone(n);
                  setFormError(null);
                  if (contactOtpChannel === "phone") {
                    setContactOtpChannel(null);
                  }
                }}
              />
            </div>
            {user.phone && !phoneDirty ? (
              <p className="mt-1.5 text-[11px] text-muted">
                Change the number to re-verify with OTP.
              </p>
            ) : null}
            {showPhoneVerify ? (
              <button
                type="button"
                className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-terracotta hover:underline disabled:opacity-60"
                disabled={contactPending}
                onClick={() => void sendContactOtp("phone")}
              >
                <BusyContent
                  busy={contactPending}
                  spinnerClassName="h-3 w-3"
                >
                  {contactOtpChannel === "phone"
                    ? "Resend OTP"
                    : "Send OTP to verify mobile"}
                </BusyContent>
              </button>
            ) : null}
          </div>

          {contactOtpChannel ? (
            <div className="border border-line bg-cream-muted/40 p-4">
              <p className="text-sm text-ink">
                Enter the OTP sent to{" "}
                <span className="font-medium">
                  {contactOtpChannel === "email"
                    ? email.trim()
                    : composePhoneE164(phoneDial, phone)}
                </span>
              </p>
              <div
                className="mt-3 flex justify-between gap-2"
                role="group"
                aria-label="One-time password"
              >
                {contactOtpDigits.map((d, i) => (
                  <input
                    key={i}
                    className="h-11 w-10 border border-line bg-white text-center text-lg tabular-nums outline-none focus:border-terracotta sm:w-11"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    disabled={contactPending}
                    onChange={(e) => {
                      const char = e.target.value.replace(/\D/g, "").slice(-1);
                      const next = [...contactOtpDigits];
                      next[i] = char;
                      setContactOtpDigits(next);
                      const code = next.join("");
                      if (char && i < OTP_LEN - 1) {
                        const el = e.target.nextElementSibling as
                          | HTMLInputElement
                          | null;
                        el?.focus();
                      }
                      if (code.length === OTP_LEN && next.every(Boolean)) {
                        void confirmContactOtp(code);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Backspace" &&
                        !contactOtpDigits[i] &&
                        i > 0
                      ) {
                        const prev = (e.target as HTMLInputElement)
                          .previousElementSibling as HTMLInputElement | null;
                        prev?.focus();
                      }
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <p className="text-[11px] text-muted">
            Sign in with email or mobile — keep at least one verified contact.
            Account email is for sign-in, support replies, and announcements.
            Checkout uses whatever email and address you enter for that order.
            New contacts need an OTP via email (Resend) or SMS (MSG91). With
            TEST_OTP=true on the API, dev codes appear in logs and the login modal.
          </p>
          <label className="flex items-start gap-3 border border-line bg-cream-muted/30 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={announceOptIn && hasVerifiedEmail(user)}
              onChange={(e) => void saveAnnounceOptIn(e.target.checked)}
              disabled={!hasVerifiedEmail(user)}
            />
            <span>
              <span className="font-medium text-ink">Announcement emails</span>
              <span className="mt-0.5 block text-xs text-muted">
                {hasVerifiedEmail(user)
                  ? "Sales, coupons, and atelier news — sent to your verified email only. On by default; turn off anytime."
                  : "Add and verify an email first — announcements require both a verified profile email and this setting on."}
              </span>
            </span>
          </label>
          {formError && tab === "profile" && editingName ? (
            <p className="text-sm text-terracotta">{formError}</p>
          ) : null}
        </section>
      )}

      {tab === "addresses" && (
        <section key="addresses" className="tab-panel grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            {(user.addresses || []).map((a) => (
              <div
                key={a.id}
                className="border border-line bg-white p-5 transition hover:border-terracotta/40"
              >
                <p className="font-medium">
                  {a.fullName}
                  {a.isDefault ? (
                    <span className="ml-2 text-[10px] uppercase tracking-widest text-terracotta">
                      Default
                    </span>
                  ) : null}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {a.addressLine1}
                  {a.addressLine2 ? `, ${a.addressLine2}` : ""}
                  <br />
                  {a.city}, {a.state} {a.pincode}
                  <br />
                  {a.phone}
                </p>
                <div className="mt-4 flex gap-4 text-xs uppercase tracking-widest">
                  <button
                    type="button"
                    className="text-terracotta hover:underline"
                    onClick={() => {
                      setEditingId(a.id);
                      setFormError(null);
                      const split = splitPhoneE164(a.phone);
                      setAddrPhoneDial(split.dial);
                      setAddrForm({
                        fullName: a.fullName,
                        phone: split.national,
                        addressLine1: a.addressLine1,
                        addressLine2: a.addressLine2 || "",
                        city: a.city,
                        state: a.state,
                        pincode: a.pincode,
                        type: a.type,
                        isDefault: a.isDefault,
                      });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="text-muted hover:text-ink"
                    onClick={async () => {
                      await deleteAddress(a.id);
                      await refresh();
                      toast("Address removed");
                    }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            {(!user.addresses || user.addresses.length === 0) && (
              <p className="text-sm text-muted">No saved addresses yet.</p>
            )}
          </div>

          <div className="h-fit space-y-3 border border-line bg-white p-5 lg:sticky lg:top-36">
            <h2 className="font-serif text-xl">
              {editingId ? "Edit address" : "Add address"}
            </h2>
            <label className="block">
              <span className="field-label">Full name</span>
              <input
                className="input-field"
                placeholder="Full name"
                value={addrForm.fullName}
                onChange={(e) => {
                  setAddrForm((f) => ({ ...f, fullName: e.target.value }));
                  setFormError(null);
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
                  setFormError(null);
                }}
                onNationalChange={(n) => {
                  setAddrForm((f) => ({ ...f, phone: n }));
                  setFormError(null);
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
                  setFormError(null);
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
                  setFormError(null);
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
                    setFormError(null);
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
                    setFormError(null);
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
                  setFormError(null);
                }}
                inputMode="numeric"
                maxLength={6}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={addrForm.isDefault}
                onChange={(e) =>
                  setAddrForm((f) => ({ ...f, isDefault: e.target.checked }))
                }
              />
              Default shipping address
            </label>
            {formError && (
              <p className="text-sm text-terracotta">{formError}</p>
            )}
            <button
              className="btn-primary w-full disabled:opacity-70"
              disabled={saving}
              onClick={() => void submitAddress()}
            >
              <BusyContent busy={saving} tone="light">
                Save address
              </BusyContent>
            </button>
          </div>
        </section>
      )}

      {tab === "support" && (
        <section key="support" className="tab-panel space-y-4">
          {!hasVerifiedEmail(user) ? (
            <div className="border border-terracotta/25 bg-terracotta/[0.04] p-4">
              <p className="text-sm text-ink/85">
                Ticket replies are emailed. Add a verified email to raise tickets
                and get return updates.
              </p>
              <Link
                href={profileAddEmailHref({ next: "/account?tab=support" })}
                className="mt-3 inline-block text-[11px] font-medium uppercase tracking-[0.12em] text-terracotta hover:underline"
              >
                Add email in Profile →
              </Link>
            </div>
          ) : null}
          <p className="text-sm text-muted">
            Track returns and order tickets. We email status updates — raise a
            new ticket from an order (Orders list or order detail).
          </p>
          {loadingTickets ? (
            <OrdersListSkeleton />
          ) : tickets.length === 0 ? (
            <div className="border border-line bg-white px-6 py-16 text-center">
              <p className="font-serif text-xl text-ink">No tickets yet</p>
              <p className="mt-2 text-sm text-muted">
                Open an order to request a return or raise a ticket.
              </p>
              <Link
                href="/account?tab=orders"
                className="btn-primary mt-8 inline-flex"
              >
                View orders
              </Link>
            </div>
          ) : (
            (() => {
              const selected =
                tickets.find((t) => t.id === selectedTicketId) || null;
              const messagesFor = (t: SupportTicket) =>
                t.messages?.length
                  ? t.messages
                  : [
                      {
                        id: "seed",
                        authorKind: "CUSTOMER" as const,
                        body: t.message,
                        createdAt: t.createdAt,
                      },
                    ];

              return (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] lg:gap-5">
                  <div
                    className={`border border-line bg-white ${
                      selected ? "hidden lg:block" : ""
                    }`}
                  >
                    <p className="border-b border-line px-4 py-3 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                      Ticket list
                    </p>
                    <ul className="divide-y divide-line">
                      {tickets.map((t) => {
                        const active = t.id === selectedTicketId;
                        return (
                          <li key={t.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedTicketId(t.id)}
                              className={`flex w-full flex-col items-start gap-1 px-4 py-3 text-left transition ${
                                active
                                  ? "bg-ink text-cream"
                                  : "hover:bg-cream-muted"
                              }`}
                            >
                              <span
                                className={`text-[10px] uppercase tracking-[0.12em] ${
                                  active ? "text-cream/70" : "text-muted"
                                }`}
                              >
                                {t.ticketNumber}
                              </span>
                              <span
                                className={`font-serif text-base leading-snug ${
                                  active ? "text-cream" : "text-ink"
                                }`}
                              >
                                {(t.type || t.category).replace(/_/g, " ")}
                              </span>
                              <span
                                className={`text-[10px] uppercase tracking-[0.1em] ${
                                  active ? "text-cream/65" : "text-ink/55"
                                }`}
                              >
                                {t.status.replace(/_/g, " ")}
                                {t.order?.orderNumber
                                  ? ` · ${t.order.orderNumber}`
                                  : ""}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div
                    className={`border border-line bg-white ${
                      selected ? "" : "hidden lg:flex lg:min-h-[18rem] lg:items-center lg:justify-center"
                    }`}
                  >
                    {!selected ? (
                      <p className="px-6 py-10 text-center text-sm text-muted">
                        Select a ticket to view status and history.
                      </p>
                    ) : (
                      <div className="flex min-h-0 flex-col">
                        <div className="border-b border-line px-4 py-3 sm:px-5">
                          <button
                            type="button"
                            className="mb-2 text-[11px] uppercase tracking-[0.12em] text-terracotta lg:hidden"
                            onClick={() => setSelectedTicketId(null)}
                          >
                            ← Ticket list
                          </button>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-xs uppercase tracking-[0.14em] text-muted">
                                {selected.ticketNumber}
                                {selected.order?.orderNumber
                                  ? ` · ${selected.order.orderNumber}`
                                  : ""}
                              </p>
                              <p className="mt-1 font-serif text-xl text-ink">
                                {(selected.type || selected.category).replace(
                                  /_/g,
                                  " ",
                                )}
                              </p>
                            </div>
                            <span className="bg-cream-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-ink/70">
                              {selected.status.replace(/_/g, " ")}
                            </span>
                          </div>
                          {selected.shipByAt &&
                          selected.status === "AWAITING_SHIPMENT" ? (
                            <p className="mt-2 text-xs text-terracotta">
                              Keep parcel ready for reverse pickup
                              {selected.returnLabelAwb
                                ? ` · AWB ${selected.returnLabelAwb}`
                                : ""}{" "}
                              by{" "}
                              {new Date(selected.shipByAt).toLocaleDateString(
                                "en-IN",
                                {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                },
                              )}
                            </p>
                          ) : null}
                          {selected.type === "RETURN" &&
                          ["OPEN", "IN_PROGRESS", "AWAITING_SHIPMENT"].includes(
                            selected.status,
                          ) ? (
                            <button
                              type="button"
                              className="mt-3 border border-line px-3 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-ink"
                              onClick={() => {
                                void (async () => {
                                  try {
                                    await cancelReturnTicket(selected.id);
                                    toast("Return cancelled", "success");
                                    const list = await fetchMySupportTickets();
                                    setTickets(list);
                                    setSelectedTicketId(null);
                                  } catch (e) {
                                    toast(
                                      e instanceof Error
                                        ? e.message
                                        : "Could not cancel",
                                      "error",
                                    );
                                  }
                                })();
                              }}
                            >
                              Cancel return
                            </button>
                          ) : null}
                          {selected.order?.orderNumber ? (
                            <Link
                              href={`/account/orders/${selected.order.orderNumber}`}
                              className="mt-2 inline-block text-xs uppercase tracking-[0.12em] text-terracotta"
                            >
                              View order →
                            </Link>
                          ) : null}
                          <p className="mt-2 text-xs text-muted">
                            Updates are emailed to you. This view is status and
                            history only.
                          </p>
                        </div>

                        <div className="max-h-[22rem] space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
                          {messagesFor(selected).map((m) => (
                            <div key={m.id} className="text-sm">
                              <p className="text-[10px] uppercase tracking-wide text-muted">
                                {m.authorKind}
                                {"emailedAt" in m && m.emailedAt
                                  ? " · emailed"
                                  : ""}
                                {"createdAt" in m && m.createdAt
                                  ? ` · ${new Date(m.createdAt).toLocaleString("en-IN", {
                                      day: "numeric",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}`
                                  : ""}
                              </p>
                              <p className="mt-0.5 whitespace-pre-wrap text-ink/85">
                                {m.body}
                              </p>
                              {"attachmentsJson" in m &&
                              Array.isArray(m.attachmentsJson)
                                ? m.attachmentsJson.map((a, i) =>
                                    a.contentType?.startsWith("image/") &&
                                    a.dataUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        key={`${m.id}-a-${i}`}
                                        src={a.dataUrl}
                                        alt={a.name || ""}
                                        className="mt-2 h-16 w-16 border border-line object-cover"
                                      />
                                    ) : null,
                                  )
                                : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </section>
      )}
    </div>
  );
}

function AccountPageFallback() {
  return <AccountPageSkeleton tab="orders" />;
}

export default function AccountPage() {
  return (
    <Suspense fallback={<AccountPageFallback />}>
      <AccountContent />
    </Suspense>
  );
}
