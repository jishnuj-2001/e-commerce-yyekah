import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Originals",
  description:
    "One-of-a-kind atelier pieces — hand block printing, embroidery, and natural dye.",
};

export default function OriginalsLayout({ children }: { children: ReactNode }) {
  return children;
}
