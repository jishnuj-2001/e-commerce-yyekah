import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Handpicked",
  description: "Curated favourites from the YYEKAH atelier.",
};

export default function HandpickedLayout({ children }: { children: ReactNode }) {
  return children;
}
