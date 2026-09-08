"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Modal from "@/components/modal";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { toast } from "@/components/toast-host";
import { ACCOUNT_NAV } from "@/lib/account-nav";
import {
  fetchMyOrders,
  fetchMyQuestions,
  fetchMySupportTickets,
  type CustomerOrder,
  type MyProductQuestion,
  type SupportTicket,
} from "@/lib/customer-api";
import { ticketStatusLabel } from "@/lib/support-labels";
import { getOrderFulfillmentCopy } from "@/lib/mock-tracking";

function displayFirstName(user: {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}) {
  if (user.name?.trim()) return user.name.trim().split(/\s+/)[0];
  if (user.email) return user.email.split("@")[0];
  if (user.phone) return user.phone.replace(/^\+91/, "");
  return "there";
}

function snippetFor(
  id: (typeof ACCOUNT_NAV)[number]["id"],
  data: {
    user: {
      name?: string | null;
      email?: string | null;
      phone?: string | null;
    };
    order: CustomerOrder | null;
    question: MyProductQuestion | null;
    ticket: SupportTicket | null;
  },
): string {
  if (id === "orders") {
    if (!data.order) return "Nothing here yet";
    return `${data.order.orderNumber} · ${getOrderFulfillmentCopy(data.order).label}`;
  }
  if (id === "profile") {
    const line =
      data.user.email || data.user.phone || data.user.name?.trim() || "";
    return line || "Add your details";
  }
  if (id === "questions") {
    if (!data.question) return "None yet";
    return data.question.body.trim() || "Question";
  }
  if (!data.ticket) return "None yet";
  return `${data.ticket.ticketNumber} · ${ticketStatusLabel(data.ticket.status)}`;
}

export default function AccountDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, isLoggedIn, logout } = useAuthStore();
  const openLogin = useUiStore((s) => s.openLogin);
  const loggedIn = isLoggedIn() && user;
  const [latestOrder, setLatestOrder] = useState<CustomerOrder | null>(null);
  const [latestQuestion, setLatestQuestion] =
    useState<MyProductQuestion | null>(null);
  const [latestTicket, setLatestTicket] = useState<SupportTicket | null>(null);

  useEffect(() => {
    if (!open || !loggedIn) return;
    let cancelled = false;
    void Promise.all([
      fetchMyOrders().catch(() => [] as CustomerOrder[]),
      fetchMyQuestions().catch(() => [] as MyProductQuestion[]),
      fetchMySupportTickets().catch(() => [] as SupportTicket[]),
    ]).then(([orders, questions, tickets]) => {
      if (cancelled) return;
      const latest = [...orders].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0];
      setLatestOrder(latest ?? null);
      setLatestQuestion(questions[0] ?? null);
      setLatestTicket(tickets[0] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, loggedIn]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="account-drawer-title"
      panelClassName="max-sm:h-[min(88dvh,100%)]"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink/10 px-5 py-5">
          <div className="min-w-0">
            <h2
              id="account-drawer-title"
              className="font-serif text-2xl tracking-tight text-ink"
            >
              {loggedIn ? `Hello, ${displayFirstName(user)}` : "Account"}
            </h2>
            {loggedIn && (user.email || user.phone) ? (
              <p className="mt-1 truncate text-[11px] text-ink/45">
                {user.email || user.phone}
              </p>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-ink/50">
                Sign in to view orders, profile, questions, and tickets.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 text-2xl leading-none text-ink/40 transition hover:text-ink"
            aria-label="Close account menu"
          >
            ×
          </button>
        </div>

        {loggedIn ? (
          <nav
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
            aria-label="Account"
          >
            <ul className="space-y-2">
              {ACCOUNT_NAV.map((item) => {
                const detail = snippetFor(item.id, {
                  user,
                  order: latestOrder,
                  question: latestQuestion,
                  ticket: latestTicket,
                });
                const thumb =
                  item.id === "orders"
                    ? latestOrder?.items?.[0]?.imageUrl
                    : null;
                return (
                  <li key={item.href} className="sf-card">
                    <Link
                      href={item.href}
                      onClick={onClose}
                      className="flex min-h-11 items-center gap-3 px-3 py-2"
                    >
                      {thumb ? (
                        <span className="relative h-10 w-8 shrink-0 overflow-hidden bg-[#f0f0f0]">
                          <Image
                            src={thumb}
                            alt=""
                            fill
                            className="object-cover"
                            sizes="32px"
                          />
                        </span>
                      ) : null}
                      <span className="min-w-0 flex-1">
                        <span className="cta-link-muted">{item.label}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink/45">
                          {detail}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}

        <div className="shrink-0 border-t border-ink/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
          {loggedIn ? (
            <button
              type="button"
              className="cta-link-muted"
              onClick={() => {
                onClose();
                logout();
                toast("Signed out", "success");
              }}
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              className="cta-link"
              onClick={() => {
                onClose();
                openLogin();
              }}
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
