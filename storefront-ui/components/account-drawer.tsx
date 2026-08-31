"use client";

import Link from "next/link";
import Modal from "@/components/modal";
import { useAuthStore } from "@/store/auth";
import { useUiStore } from "@/store/ui";
import { toast } from "@/components/toast-host";

const LINKS = [
  { href: "/account?tab=profile", label: "Profile" },
  { href: "/account?tab=orders", label: "Orders" },
  { href: "/account?tab=support", label: "Tickets" },
] as const;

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

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      labelledBy="account-drawer-title"
      panelClassName="bg-white max-sm:h-[min(88dvh,100%)]"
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
                Sign in to view orders, profile, and tickets.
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
            <ul className="space-y-0">
              {LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    className="flex min-h-11 items-center py-2"
                  >
                    <span className="cta-link-muted">{item.label}</span>
                  </Link>
                </li>
              ))}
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
