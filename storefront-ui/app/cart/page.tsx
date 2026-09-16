"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUiStore } from "@/store/ui";

/** Deep-link /cart → open bag drawer and return home. */
export default function CartPage() {
  const router = useRouter();
  const openBag = useUiStore((s) => s.openBag);

  useEffect(() => {
    openBag();
    router.replace("/");
  }, [openBag, router]);

  return (
    <main className="container-site inward-enter-top py-16 text-center">
      <p className="text-sm text-muted">Opening your bag…</p>
    </main>
  );
}
