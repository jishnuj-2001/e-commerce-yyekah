"use client";

import { useEffect } from "react";
import { useAuthStore } from "@/store/auth";

/** Hydrate customer session once on the client. */
export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return <>{children}</>;
}
