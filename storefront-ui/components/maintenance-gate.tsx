"use client";

import { useEffect, useState } from "react";
import { fetchBootstrap } from "@/lib/customer-api";

/** Soft-close overlay when Settings → maintenance mode is on. */
export default function MaintenanceGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const [maintenance, setMaintenance] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    void fetchBootstrap()
      .then((b) => {
        setMaintenance(Boolean((b as { maintenanceMode?: boolean }).maintenanceMode));
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  if (!checked) return <>{children}</>;

  if (maintenance) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center bg-paper px-6 text-center">
        <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
          Temporarily closed
        </p>
        <h1 className="mt-3 font-serif text-3xl text-ink md:text-4xl">
          We&apos;ll be back soon
        </h1>
        <p className="mt-3 max-w-md text-sm text-muted">
          The atelier is offline for a short pause. Checkout and browsing are
          unavailable — please try again later.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
