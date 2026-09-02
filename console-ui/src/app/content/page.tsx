"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function LegacyContentRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const tab = searchParams.get("tab");
    const section = searchParams.get("section");
    if (tab === "campaigns") {
      router.replace("/experience/campaigns");
      return;
    }
    if (section) {
      router.replace(`/settings/content?section=${encodeURIComponent(section)}`);
      return;
    }
    router.replace("/settings/content");
  }, [router, searchParams]);

  return null;
}

export default function LegacyContentPage() {
  return (
    <Suspense fallback={null}>
      <LegacyContentRedirect />
    </Suspense>
  );
}
