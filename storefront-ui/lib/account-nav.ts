export const ACCOUNT_NAV = [
  { id: "orders", href: "/account?tab=orders", label: "Orders" },
  { id: "profile", href: "/account?tab=profile", label: "Profile" },
  { id: "questions", href: "/account?tab=questions", label: "Questions" },
  { id: "support", href: "/account?tab=support", label: "Tickets" },
] as const;

export type AccountNavId = (typeof ACCOUNT_NAV)[number]["id"];
