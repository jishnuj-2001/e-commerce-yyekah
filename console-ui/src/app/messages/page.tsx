"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MessagesRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/providers");
  }, [router]);
  return null;
}
