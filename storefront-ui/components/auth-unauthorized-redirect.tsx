"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export default function AuthUnauthorizedRedirect() {
  const router = useRouter();
  const redirectedRef = useRef(false);

  useEffect(() => {
    function onUnauthorized() {
      if (redirectedRef.current) return;
      redirectedRef.current = true;
      router.replace("/");
    }

    window.addEventListener("yyekah-auth-unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener(
        "yyekah-auth-unauthorized",
        onUnauthorized,
      );
    };
  }, [router]);

  return null;
}

