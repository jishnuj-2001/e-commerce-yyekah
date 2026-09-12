"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import {
  cancelReturnTicket,
  deleteAddress,
  fetchMyOrders,
  fetchMyQuestions,
  fetchMySupportTickets,
  attachmentSrc,
  requestContactOtp,
  submitSelfShipTracking,
  updateMe,
  verifyContactOtp,
  type CustomerAddress,
  type CustomerOrder,
  type MyProductQuestion,
  type SupportTicket,
} from "@/lib/customer-api";
import { getRefundCopy, getOrderFulfillmentCopy } from "@/lib/mock-tracking";
import { formatINR } from "@/lib/format";
import { canTrackOrder } from "@/lib/order-actions";
import {
  hasVerifiedEmail,
  profileAddEmailHref,
} from "@/lib/contact";
import { isValidEmail } from "@/lib/validation";
import { AccountPageSkeleton, AccountCardListSkeleton, OrdersListSkeleton } from "@/components/skeletons";
import { BusyContent } from "@/components/loader";
import { toast } from "@/components/toast-host";
import AuthGate from "@/components/auth-gate";
import OrderActionsPanel from "@/components/order-actions-panel";
import AddressFormModal from "@/components/address-form-modal";
import Modal from "@/components/modal";
import { OrderStatusPill } from "@/components/order-ui";
import ShipmentTrackDrawer from "@/components/shipment-track-drawer";
import { useRequireAccount } from "@/lib/use-require-account";
import {
  CANCEL_RETURN_CONFIRM,
  customerCanCancelReturn,
  customerTicketAuthor,
  customerTicketBody,
  ticketKindLabel,
  ticketStatusLabel,
} from "@/lib/support-labels";
import { safeNextPath } from "@/lib/safe-href";
import { awaitAtLeast } from "@/lib/await-at-least";
import Presence from "@/components/presence";
import TabHeading from "@/components/tab-heading";

type Tab = "orders" | "profile" | "questions" | "support";
const OTP_LEN = 6;

function OrderCard({
  order,
  onAction,
  onTrack,
}: {
  order: CustomerOrder;
  onAction?: () => void;
  onTrack?: (order: CustomerOrder) => void;
}) {
  const copy = getOrderFulfillmentCopy(order);
  const placed = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
  const showTrack = canTrackOrder(order);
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
    <article className="account-glass-card group transition duration-300">
      <Link href={`/account/orders/${order.orderNumber}`} className="block p-4 sm:p-5">
        <div className="flex gap-4 sm:gap-5">
          <div className="flex shrink-0 -space-x-2.5">
            {order.items.slice(0, 3).map((item, i) => (
              <div
                key={`${item.productName}-${i}`}
                className="relative h-[4.5rem] w-12 overflow-hidden bg-[#f0f0f0] ring-2 ring-white sm:h-20 sm:w-14"
                style={{ zIndex: 3 - i }}
              >
                {item.imageUrl ? (
                  <Image
                    src={item.imageUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="72px"
                  />
                ) : null}
              </div>
            ))}
            {order.items.length > 3 ? (
              <div
                className="relative flex h-[4.5rem] w-12 items-center justify-center bg-ink/[0.04] text-[10px] text-ink/50 ring-2 ring-white sm:h-20 sm:w-14"
                style={{ zIndex: 0 }}
              >
                +{order.items.length - 3}
              </div>
            ) : null}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                  {placed ? placed : "Order"}
                </p>
                <p className="mt-1 truncate font-serif text-lg tracking-tight text-ink sm:text-xl">
                  {order.orderNumber}
                </p>
              </div>
              <OrderStatusPill
                label={copy.label}
                tone={
                  copy.tone === "progress"
                    ? "active"
                    : copy.tone === "done"
                      ? "done"
                      : "muted"
                }
              />
            </div>
            {order.status === "CANCEL_REQUESTED" ? (
              <p className="mt-1.5 text-[11px] text-ink/40">
                We’re reviewing your cancellation — refund after we confirm it hasn’t left
              </p>
            ) : order.status.startsWith("RETURN_") ||
              order.status.startsWith("RVP_") ? (
              <p className="mt-1.5 text-[11px] text-ink/40">
                Return in progress · we’ll update this ticket
              </p>
            ) : null}
            <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink/50">
              {order.items.map((i) => i.productName).join(" · ")}
            </p>
            {(order.packs?.length ?? 0) > 1 ? (
              <p className="mt-1.5 text-[11px] text-ink/40">
                {order.packs!.length} packs
                {failedPacks > 0 ? ` · ${failedPacks} couldn’t ship` : ""}
              </p>
            ) : (order.trackingNumber || order.courier) && showTrack ? (
              <p className="mt-1.5 text-[11px] text-ink/40">
                {order.courier ? `${order.courier}` : "Tracking"}
                {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
              </p>
            ) : null}
            {refund ? (
              <p className="mt-1.5 text-[11px] text-ink/40">
                {refund.label}
                {refundAmt ? ` · ${refundAmt}` : ""}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-serif text-lg tabular-nums text-ink sm:text-xl">
                {formatINR(order.totalPaise / 100)}
              </p>
            </div>
          </div>
        </div>
      </Link>
      <div className="border-t border-ink/10 px-4 py-3 sm:px-5">
        <OrderActionsPanel
          order={order}
          compact
          onAction={onAction}
          extraActions={
            showTrack ? (
              <button
                type="button"
                className="border border-line px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink transition hover:border-ink hover:text-ink"
                onClick={() => onTrack?.(order)}
              >
                Track
              </button>
            ) : null
          }
        />
      </div>
    </article>
  );
}

function AccountContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = (searchParams.get("tab") as string) || "orders";
  const tab = (
    rawTab === "addresses" ? "profile" : rawTab
  ) as Tab;
  const needEmail = searchParams.get("need") === "email";
  const returnTo = safeNextPath(searchParams.get("next"));
  const emailSectionRef = useRef<HTMLDivElement>(null);
  const firstOrdersFetch = useRef(true);
  const firstQuestionsFetch = useRef(true);
  const firstTicketsFetch = useRef(true);
  const { ready, user, refresh } = useAuthStore();
  const requireAccount = useRequireAccount();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [questions, setQuestions] = useState<MyProductQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [trackOrder, setTrackOrder] = useState<CustomerOrder | null>(null);
  const [name, setName] = useState("");
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [email, setEmail] = useState("");
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] =
    useState<CustomerAddress | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [contactOtpOpen, setContactOtpOpen] = useState(false);
  const [contactOtpDigits, setContactOtpDigits] = useState<string[]>(() =>
    Array(OTP_LEN).fill(""),
  );
  const [contactPending, setContactPending] = useState(false);
  const [announceOptIn, setAnnounceOptIn] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selfShipTracking, setSelfShipTracking] = useState("");
  const [selfShipPending, setSelfShipPending] = useState(false);
  const ticketParam = searchParams.get("ticket");

  useEffect(() => {
    if (rawTab === "addresses") {
      router.replace("/account?tab=profile");
    }
  }, [rawTab, router]);

  useEffect(() => {
    if (!ticketParam || tab === "support") return;
    router.replace(
      `/account?tab=support&ticket=${encodeURIComponent(ticketParam)}`,
    );
  }, [ticketParam, tab, router]);

  useEffect(() => {
    if (!ready) return;
    if (!requireAccount()) return;
    setName(user?.name || "");
    setNameDraft(user?.name || "");
    setEmail(user?.email || "");
    setEmailDraft(user?.email || "");
    setAnnounceOptIn(user?.announceEmailOptIn !== false);
    setContactOtpOpen(false);
    setContactOtpDigits(Array(OTP_LEN).fill(""));
  }, [ready, user, requireAccount]);

  useEffect(() => {
    if (tab !== "profile" || !needEmail) return;
    setEmailModalOpen(true);
    emailSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [tab, needEmail]);

  useEffect(() => {
    if (tab !== "orders") return;
    if (!user?.id) return;
    setLoadingOrders(true);
    const ordersWork = fetchMyOrders();
    const ordersReady = firstOrdersFetch.current
      ? awaitAtLeast(ordersWork)
      : ordersWork;
    firstOrdersFetch.current = false;
    void ordersReady
      .then(setOrders)
      .catch(() => toast("Could not load orders", "error"))
      .finally(() => setLoadingOrders(false));
  }, [ready, tab, user?.id]);

  useEffect(() => {
    if (tab !== "questions") return;
    if (!user?.id) return;
    setLoadingQuestions(true);
    const questionsWork = fetchMyQuestions();
    const questionsReady = firstQuestionsFetch.current
      ? awaitAtLeast(questionsWork)
      : questionsWork;
    firstQuestionsFetch.current = false;
    void questionsReady
      .then(setQuestions)
      .catch(() => toast("Could not load questions", "error"))
      .finally(() => setLoadingQuestions(false));
  }, [ready, tab, user?.id]);

  useEffect(() => {
    if (tab !== "support") return;
    if (!user?.id) return;
    setLoadingTickets(true);
    const ticketsWork = fetchMySupportTickets();
    const ticketsReady = firstTicketsFetch.current
      ? awaitAtLeast(ticketsWork)
      : ticketsWork;
    firstTicketsFetch.current = false;
    void ticketsReady
      .then((rows) => {
        setTickets(rows);
        setSelectedTicketId((prev) => {
          if (ticketParam && rows.some((t) => t.id === ticketParam)) {
            return ticketParam;
          }
          if (prev && rows.some((t) => t.id === prev)) return prev;
          return rows[0]?.id ?? null;
        });
      })
      .catch(() => toast("Could not load support tickets", "error"))
      .finally(() => setLoadingTickets(false));
  }, [ready, tab, user?.id, ticketParam]);

  useEffect(() => {
    setSelfShipTracking("");
  }, [selectedTicketId]);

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
      <AuthGate
        title="Sign in"
        description="Sign in to view your orders, profile, and support tickets."
        notice="account"
      />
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
      setNameModalOpen(false);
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
      toast(checked ? "Offers emails on" : "Offers emails off", "success");
    } catch (e) {
      setAnnounceOptIn(!checked);
      toast((e as Error).message, "error");
    }
  }

  const emailDirty =
    emailDraft.trim().toLowerCase() !== (user.email || "").toLowerCase();
  const showEmailVerify =
    isValidEmail(emailDraft) && (!user.emailVerified || emailDirty);

  async function sendContactOtp() {
    setFormError(null);
    if (!isValidEmail(emailDraft)) {
      setFormError("Enter a valid email address");
      toast("Enter a valid email address", "error");
      return;
    }

    setContactPending(true);
    try {
      const res = await requestContactOtp({ email: emailDraft.trim() });
      setContactOtpOpen(true);
      setContactOtpDigits(Array(OTP_LEN).fill(""));
      toast(`OTP emailed to ${res.destination}`, "success");
    } catch (e) {
      const msg = (e as Error).message;
      setFormError(msg);
      toast(msg, "error");
    } finally {
      setContactPending(false);
    }
  }

  async function confirmContactOtp(code: string) {
    if (!contactOtpOpen || code.length !== OTP_LEN) return;
    setContactPending(true);
    setFormError(null);
    try {
      await verifyContactOtp({ email: emailDraft.trim(), code });
      await refresh();
      setEmail(emailDraft.trim());
      setContactOtpOpen(false);
      setContactOtpDigits(Array(OTP_LEN).fill(""));
      setEmailModalOpen(false);
      toast("Email verified and saved", "success");
      if (returnTo) {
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

  function closeEmailModal() {
    setEmailModalOpen(false);
    setEmailDraft(user?.email || "");
    setContactOtpOpen(false);
    setContactOtpDigits(Array(OTP_LEN).fill(""));
    setFormError(null);
  }

  const titles: Record<Tab, string> = {
    orders: "Orders",
    profile: "Profile",
    questions: "Questions",
    support: "Tickets",
  };

  return (
    <>
    <div className="skeleton-swap-in">
      <TabHeading childKey={tab} title={titles[tab] || titles.orders} />
      <Presence childKey={tab} variant="fade-up" mode="wait">
      {tab === "orders" && (
        <section key="orders" className="tab-panel">
          {loadingOrders ? (
            <OrdersListSkeleton />
          ) : orders.length === 0 ? (
            <div className="skeleton-swap-in py-16 text-center sm:py-20">
              <p className="font-serif text-2xl text-ink">Nothing here yet</p>
              <p className="mx-auto mt-2 max-w-sm text-sm text-ink/50">
                Orders and tracking show up here after you check out.
              </p>
              <Link href="/shop" className="cta-link mt-8 inline-flex">
                Shop the collection
              </Link>
            </div>
          ) : (
            <div className="skeleton-swap-in grid gap-4 sm:gap-5">
              {orders.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  onAction={reloadOrders}
                  onTrack={setTrackOrder}
                />
              ))}
                  </div>
          )}
        </section>
      )}

      {tab === "profile" && (
        <section key="profile" className="tab-panel space-y-6 sm:space-y-8">
          <div
            ref={emailSectionRef}
            className="account-glass-card space-y-4 p-5 sm:p-6"
          >
            {needEmail && !hasVerifiedEmail(user) ? (
              <p className="text-sm text-ink/70">
                Add a verified email for ticket replies and announcements — you
                can still sign in with mobile.
              </p>
            ) : null}

            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 text-sm">
              <button
                type="button"
                className="group text-left"
                onClick={() => {
                  setNameDraft(name);
                  setFormError(null);
                  setNameModalOpen(true);
                }}
              >
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                  Display name
                </span>
                <span className="mt-0.5 block text-ink group-hover:opacity-70">
                  {name.trim() || "Add name"}
                </span>
              </button>
              <button
                type="button"
                className="group text-left"
                onClick={() => {
                  setEmailDraft(user.email || "");
                  setContactOtpOpen(false);
                  setContactOtpDigits(Array(OTP_LEN).fill(""));
                  setFormError(null);
                  setEmailModalOpen(true);
                }}
              >
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                  Email
                  {user.email && user.emailVerified ? " · verified" : ""}
                </span>
                <span className="mt-0.5 block text-ink group-hover:opacity-70">
                  {email.trim() || "Add email"}
                </span>
              </button>
              {user.phone ? (
                <div>
                  <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                    Mobile
                  </span>
                  <span className="mt-0.5 block text-ink/70">{user.phone}</span>
                </div>
              ) : null}
            </div>

            <label className="flex cursor-pointer items-center gap-3 text-sm text-ink/70">
              <input
                type="checkbox"
                className="h-4 w-4 accent-ink"
                checked={announceOptIn && hasVerifiedEmail(user)}
                onChange={(e) => void saveAnnounceOptIn(e.target.checked)}
                disabled={!hasVerifiedEmail(user)}
              />
              <span>
                YYEKAH offers and collection emails
                {!hasVerifiedEmail(user) ? (
                  <span className="text-ink/40"> — verify email first</span>
                ) : (
                  <span className="mt-0.5 block text-[11px] text-ink/40">
                    Order, support, and sign-in codes are always sent.
                  </span>
                )}
              </span>
            </label>
          </div>

          <div className="account-glass-card space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-ink/40">
                  Delivery
                </p>
                <h2 className="mt-1 font-serif text-2xl tracking-tight text-ink sm:text-3xl">
                  Addresses
                </h2>
              </div>
              <button
                type="button"
                className="nav-link text-[11px] font-medium uppercase tracking-[0.16em] text-ink"
                onClick={() => {
                  setEditingAddress(null);
                  setAddressModalOpen(true);
                }}
              >
                + Add
              </button>
                </div>

            {(user.addresses || []).length === 0 ? (
              <div className="py-12 text-center sm:py-16">
                <p className="font-serif text-xl text-ink">No addresses yet</p>
                <p className="mt-2 text-sm text-ink/50">
                  Save one for faster checkout.
                </p>
                  <button
                  type="button"
                  className="cta-link mt-6 inline-flex"
                  onClick={() => {
                    setEditingAddress(null);
                    setAddressModalOpen(true);
                  }}
                >
                  Add address
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-ink/10">
                {(user.addresses || []).map((a) => (
                  <li
                    key={a.id}
                    className="flex flex-col gap-3 py-5 first:pt-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">
                        {a.fullName}
                        {a.isDefault ? (
                          <span className="ml-2 text-[10px] font-medium uppercase tracking-[0.14em] text-ink/40">
                            Default
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink/55">
                        {a.addressLine1}
                        {a.addressLine2 ? `, ${a.addressLine2}` : ""}
                        <br />
                        {a.city}, {a.state} {a.pincode}
                        {a.countryCode ? ` · ${a.countryCode}` : ""}
                        <br />
                        {a.phone}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-4 text-[11px] font-medium uppercase tracking-[0.14em]">
                      <button
                        type="button"
                        className="text-ink/55 transition hover:text-ink"
                        onClick={() => {
                          setEditingAddress(a);
                          setAddressModalOpen(true);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-ink/35 transition hover:text-ink"
                        onClick={async () => {
                          await deleteAddress(a.id);
                          await refresh();
                          toast("Address removed");
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Modal
            open={nameModalOpen}
            onClose={() => {
              setNameModalOpen(false);
              setNameDraft(name);
              setFormError(null);
            }}
            variant="drawer"
            labelledBy="edit-name-title"
            panelClassName="!max-w-md"
          >
            <div className="px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                    Profile
                  </p>
                  <h2
                    id="edit-name-title"
                    className="mt-1 font-serif text-2xl text-ink"
                  >
                    Edit display name
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNameModalOpen(false);
                    setNameDraft(name);
                    setFormError(null);
                  }}
                  className="flex h-9 w-9 items-center justify-center text-2xl leading-none text-ink/45 transition hover:text-ink"
                  aria-label="Close"
                >
                  ×
                  </button>
              </div>
              <label className="mt-5 block">
                <span className="field-label">Display name</span>
                <input
                  className="input-field"
                  placeholder="Shown on reviews and questions"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setFormError(null);
                  }}
                  autoFocus
                />
                <span className="mt-1.5 block text-[11px] leading-relaxed text-ink/45">
                  This is you on the store — not the name a piece is delivered to.
                </span>
              </label>
              {formError && nameModalOpen ? (
                <p className="mt-2 text-sm text-ink">{formError}</p>
              ) : null}
              <div className="modal-footer-primary mt-5">
                  <button
                  type="button"
                  className="btn-modal-primary"
                  disabled={savingName}
                  onClick={() => void saveName()}
                >
                  <BusyContent busy={savingName} tone="light">
                    Save name
                  </BusyContent>
                  </button>
              </div>
            </div>
          </Modal>

          <Modal
            open={emailModalOpen}
            onClose={closeEmailModal}
            variant="drawer"
            labelledBy="edit-email-title"
            panelClassName="!max-w-md"
          >
            <div className="px-5 py-5">
              <div className="flex items-start justify-between gap-3">
                    <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/45">
                    Profile
                  </p>
                  <h2
                    id="edit-email-title"
                    className="mt-1 font-serif text-2xl text-ink"
                  >
                    {user.email ? "Update email" : "Add email"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeEmailModal}
                  className="flex h-9 w-9 items-center justify-center text-2xl leading-none text-ink/45 transition hover:text-ink"
                  aria-label="Close"
                >
                  ×
                </button>
                    </div>
              <label className="mt-5 block">
                <span className="field-label">Email</span>
                      <input
                  className="input-field"
                        type="email"
                  placeholder="you@example.com"
                  value={emailDraft}
                  onChange={(e) => {
                    setEmailDraft(e.target.value);
                    setFormError(null);
                    if (contactOtpOpen) setContactOtpOpen(false);
                  }}
                  autoComplete="email"
                  autoFocus
                />
              </label>
              {showEmailVerify ? (
                <button
                  type="button"
                  className="mt-3 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/70 hover:text-ink disabled:opacity-60"
                  disabled={contactPending}
                  onClick={() => void sendContactOtp()}
                >
                  <BusyContent
                    busy={contactPending}
                    spinnerClassName="h-3 w-3"
                  >
                    {contactOtpOpen
                      ? "Resend OTP"
                      : "Send OTP to verify email"}
                  </BusyContent>
                </button>
              ) : null}
              {contactOtpOpen ? (
                <div className="mt-4 border border-line bg-paper-muted/40 p-4">
                  <p className="text-sm text-ink">
                    Enter the OTP sent to{" "}
                    <span className="font-medium">{emailDraft.trim()}</span>
                  </p>
                  <div
                    className="mt-3 flex justify-between gap-2"
                    role="group"
                    aria-label="One-time password"
                  >
                    {contactOtpDigits.map((d, i) => (
                      <input
                        key={i}
                        className="otp-digit-glass"
                        inputMode="numeric"
                        maxLength={1}
                        value={d}
                        disabled={contactPending}
                        onChange={(e) => {
                          const char = e.target.value
                            .replace(/\D/g, "")
                            .slice(-1);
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
              {formError && emailModalOpen ? (
                <p className="mt-2 text-sm text-ink">{formError}</p>
              ) : null}
            </div>
          </Modal>

          <AddressFormModal
            open={addressModalOpen}
            onClose={() => {
              setAddressModalOpen(false);
              setEditingAddress(null);
            }}
            initial={editingAddress}
            accountPhone={user.phone}
            makeDefault={
              !editingAddress && (user.addresses || []).length === 0
            }
            onSaved={async () => {
              const wasEdit = Boolean(editingAddress?.id);
              await refresh();
              toast(wasEdit ? "Address updated" : "Address saved", "success");
            }}
          />
        </section>
      )}

      {tab === "questions" && (
        <section key="questions" className="tab-panel space-y-6">
          <div className="account-glass-card p-5 sm:p-6">
            <p className="text-sm text-ink/50">
              Product questions you asked. We email you when YYEKAH publishes a
              reply. Order issues stay on Tickets.
            </p>
          </div>
          {loadingQuestions ? (
            <AccountCardListSkeleton />
          ) : questions.length === 0 ? (
            <div className="skeleton-swap-in py-16 text-center sm:py-20">
              <p className="font-serif text-2xl text-ink">No questions</p>
              <p className="mt-2 text-sm text-ink/50">
                Ask about fit or fabric from a product page.
              </p>
            </div>
          ) : (
            <ul className="skeleton-swap-in space-y-3">
              {questions.map((q) => (
                <li key={q.id} className="account-glass-card p-5 sm:p-6">
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink/40">
                    <span
                      className={
                        q.status === "ANSWERED"
                          ? "text-[color:var(--sage)]"
                          : q.status === "REJECTED"
                            ? "text-ink/40"
                            : "text-[color:var(--brass)]"
                      }
                    >
                      {q.status === "ANSWERED"
                        ? "Answered"
                        : q.status === "REJECTED"
                          ? "Not published"
                          : "Open"}
                    </span>
                    <span className="ml-2 normal-case tracking-normal text-ink/30">
                      {new Date(q.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                  </p>
                  <p className="mt-2 font-serif text-lg text-ink">
                    {q.product.name}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink/70">
                    {q.body}
                  </p>
                  {q.answer?.body ? (
                    <p className="mt-3 border-l border-ink/15 pl-3 text-sm leading-relaxed text-ink/60">
                      {q.answer.body}
                    </p>
                  ) : q.status === "REJECTED" ? (
                    <p className="mt-3 text-xs text-ink/40">
                      This question wasn’t published.
                    </p>
                  ) : (
                    <p className="mt-3 text-xs text-ink/40">Awaiting reply</p>
                  )}
                  <Link
                    href={`/product/${q.product.slug || q.product.id}`}
                    className="cta-link mt-4 inline-flex"
                  >
                    View on product
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "support" && (
        <section key="support" className="tab-panel space-y-6">
          <div className="account-glass-card p-5 sm:p-6">
          {!hasVerifiedEmail(user) ? (
            <p className="text-sm text-ink/65">
              Ticket replies are emailed.{" "}
              <Link
                href={profileAddEmailHref({ next: "/account?tab=support" })}
                className="nav-link text-ink"
              >
                Add email
              </Link>{" "}
              to request a return or cancellation and get email updates.
            </p>
          ) : (
            <p className="text-sm text-ink/50">
              Returns, cancellations, and refunds for your orders. We email
              updates to your verified address.
            </p>
          )}
                    </div>
          {loadingTickets ? (
            <AccountCardListSkeleton />
          ) : tickets.length === 0 ? (
            <div className="skeleton-swap-in py-16 text-center sm:py-20">
              <p className="font-serif text-2xl text-ink">No tickets</p>
              <p className="mt-2 text-sm text-ink/50">
                Request a return or cancellation from an order. When you do,
                the conversation with YYEKAH shows here.
              </p>
                    <Link
                href="/account?tab=orders"
                className="cta-link mt-8 inline-flex"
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
                <div className="skeleton-swap-in grid gap-6 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] lg:gap-10 lg:border-t lg:border-ink/10 lg:pt-8">
                  <aside className={selected ? "hidden lg:block" : ""}>
                    <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/40">
                      Your tickets
                    </p>
                    <ul className="mt-3 divide-y divide-ink/10">
                      {tickets.map((t) => {
                        const active = t.id === selectedTicketId;
                        return (
                          <li key={t.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedTicketId(t.id)}
                              className={`flex w-full flex-col items-start gap-0.5 py-4 text-left transition ${
                                active ? "text-ink" : "text-ink/55 hover:text-ink"
                              }`}
                            >
                              <span className="text-[10px] uppercase tracking-[0.14em] text-ink/40">
                                {t.ticketNumber}
                              </span>
                              <span className="font-serif text-lg leading-snug">
                                {ticketKindLabel(t)}
                              </span>
                              <span
                                className={`text-[10px] uppercase tracking-[0.12em] ${
                                  t.status === "RESOLVED" || t.status === "CLOSED"
                                    ? "text-[color:var(--sage)]"
                                    : t.status === "OPEN"
                                      ? "text-[color:var(--madder)]"
                                      : "text-[color:var(--brass)]"
                                }`}
                              >
                                {ticketStatusLabel(t.status)}
                                {t.order?.orderNumber
                                  ? ` · ${t.order.orderNumber}`
                                  : ""}
                              </span>
                    </button>
                          </li>
                        );
                      })}
                    </ul>
                  </aside>

                  <section
                    className={
                      selected
                        ? "min-w-0"
                        : "hidden lg:block"
                    }
                    aria-label="Ticket conversation"
                  >
                    {!selected ? (
                      <div className="flex min-h-[14rem] items-center justify-center border border-dashed border-ink/15 px-6 py-10 text-center">
                        <p className="text-sm text-ink/45">
                          Select a ticket to read the conversation.
                        </p>
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          className="mb-4 text-[11px] uppercase tracking-[0.14em] text-ink/50 lg:hidden"
                          onClick={() => setSelectedTicketId(null)}
                        >
                          ← All tickets
                        </button>
                        <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-ink/40">
                          Conversation
                        </p>
                        <div className="mt-3 flex flex-wrap items-start justify-between gap-2 border-b border-ink/10 pb-4">
                          <div>
                            <p className="text-[10px] uppercase tracking-[0.14em] text-ink/40">
                              {selected.ticketNumber}
                              {selected.order?.orderNumber
                                ? ` · ${selected.order.orderNumber}`
                                : ""}
                            </p>
                            <p className="mt-1 font-serif text-2xl text-ink">
                              {ticketKindLabel(selected)}
                            </p>
                          </div>
                          <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink/50">
                            {ticketStatusLabel(selected.status)}
                          </span>
                        </div>
                        {selected.shipByAt &&
                        selected.status === "AWAITING_SHIPMENT" ? (
                          <p className="mt-3 text-xs text-ink/70">
                            {selected.returnLabelAwb?.startsWith("SELF-")
                              ? "Ship the parcel back yourself"
                              : "Keep parcel ready for reverse pickup"}
                            {selected.returnLabelAwb
                              ? ` · tracking ${selected.returnLabelAwb}`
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
                        selected.status === "AWAITING_SHIPMENT" &&
                        selected.returnLabelAwb?.startsWith("SELF-") ? (
                          <div className="mt-4 space-y-2 border border-ink/10 bg-paper-muted/40 px-3 py-3">
                            <label className="block">
                              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-ink/40">
                                Courier tracking number
                              </span>
                              <input
                                type="text"
                                value={selfShipTracking}
                                onChange={(e) =>
                                  setSelfShipTracking(e.target.value)
                                }
                                disabled={selfShipPending}
                                placeholder="e.g. tracking number"
                                className="mt-2 w-full border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-ink disabled:opacity-60"
                              />
                            </label>
                            <button
                              type="button"
                              disabled={
                                selfShipPending ||
                                selfShipTracking.trim().length < 5
                              }
                              className="cta-link-muted !min-h-9 disabled:opacity-50"
                              onClick={() => {
                                void (async () => {
                                  const trackingNumber =
                                    selfShipTracking.trim();
                                  if (trackingNumber.length < 5) return;
                                  setSelfShipPending(true);
                                  try {
                                    const updated =
                                      await submitSelfShipTracking(
                                        selected.id,
                                        trackingNumber,
                                      );
                                    setTickets((prev) =>
                                      prev.map((t) =>
                                        t.id === updated.id ? updated : t,
                                      ),
                                    );
                                    setSelfShipTracking("");
                                    toast("Tracking submitted", "success");
                                  } catch (e) {
                                    toast(
                                      e instanceof Error
                                        ? e.message
                                        : "Could not submit tracking",
                                      "error",
                                    );
                                  } finally {
                                    setSelfShipPending(false);
                                  }
                                })();
                              }}
                            >
                              <BusyContent
                                busy={selfShipPending}
                                spinnerClassName="h-3.5 w-3.5"
                              >
                                Submit courier tracking
                              </BusyContent>
                            </button>
                          </div>
                        ) : null}
                        {selected.type === "RETURN" &&
                        customerCanCancelReturn(selected) ? (
                          <>
                            <p className="mt-4 text-[11px] leading-relaxed text-ink/45">
                              You can cancel until pickup. After the courier
                              collects the parcel, we inspect it and then
                              process the refund.
                            </p>
                            <button
                              type="button"
                              className="mt-2 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/55 hover:text-ink"
                              onClick={() => {
                                void (async () => {
                                  if (!window.confirm(CANCEL_RETURN_CONFIRM)) {
                                    return;
                                  }
                                  try {
                                    await cancelReturnTicket(selected.id);
                                    toast("Return cancelled", "success");
                                    const list = await fetchMySupportTickets();
                                    setTickets(list);
                                    setSelectedTicketId(list[0]?.id ?? null);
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
                          </>
                        ) : null}
                        {selected.order?.orderNumber ? (
                          <Link
                            href={`/account/orders/${selected.order.orderNumber}`}
                            className="mt-3 inline-block text-[11px] uppercase tracking-[0.14em] text-ink"
                          >
                            View order →
                          </Link>
                        ) : null}

                        <div className="mt-6 space-y-5">
                          {messagesFor(selected).map((m) => (
                            <div key={m.id} className="text-sm">
                              <p className="text-[10px] uppercase tracking-wide text-ink/40">
                                {customerTicketAuthor(m.authorKind)}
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
                              <p className="mt-1 whitespace-pre-wrap text-ink/80">
                                {customerTicketBody(m.authorKind, m.body)}
                              </p>
                              {"attachmentsJson" in m &&
                              Array.isArray(m.attachmentsJson)
                                ? m.attachmentsJson.map((a, i) => {
                                    const src = attachmentSrc(a);
                                    return a.contentType?.startsWith("image/") &&
                                      src ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        key={`${m.id}-a-${i}`}
                                        src={src}
                                        alt={a.name || ""}
                                        className="mt-2 h-16 w-16 object-cover"
                                      />
                                    ) : null;
                                  })
                                : null}
                            </div>
                          ))}
                        </div>
                        <p className="mt-6 border-t border-ink/10 pt-4 text-[13px] leading-relaxed text-ink/55">
                          We email updates to your verified address. Reply to
                          that email if you need to follow up.
                        </p>
                    </div>
                    )}
                  </section>
                </div>
              );
            })()
          )}
        </section>
      )}
      </Presence>
    </div>
    <ShipmentTrackDrawer
      open={Boolean(trackOrder)}
      orderNumber={trackOrder?.orderNumber ?? null}
      seed={trackOrder}
      onClose={() => setTrackOrder(null)}
    />
  </>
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
