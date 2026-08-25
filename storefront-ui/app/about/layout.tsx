import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "About",
  description:
    "YYEKAH means unique. Slow fashion rooted in Indian craft — hand printing, natural dyeing, embroidery.",
};

export default function AboutLayout({ children }: { children: ReactNode }) {
  return children;
}
