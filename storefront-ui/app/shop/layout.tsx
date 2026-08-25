import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Shop",
  description:
    "Browse handcrafted clothing — kurta sets, sarees, dresses, and more from the YYEKAH atelier.",
};

export default function ShopLayout({ children }: { children: ReactNode }) {
  return children;
}
