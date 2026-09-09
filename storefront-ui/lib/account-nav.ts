export const ACCOUNT_NAV = [
  { id: "profile", href: "/account?tab=profile", label: "Profile" },
  { id: "orders", href: "/account?tab=orders", label: "Orders" },
  { id: "questions", href: "/account?tab=questions", label: "Questions" },
  { id: "support", href: "/account?tab=support", label: "Tickets" },
] as const;

export type AccountNavId = (typeof ACCOUNT_NAV)[number]["id"];
