import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Offers",
  description: "Current coupons and thoughtful savings at YYEKAH.",
};

export default function OffersLayout({ children }: { children: ReactNode }) {
  return children;
}
