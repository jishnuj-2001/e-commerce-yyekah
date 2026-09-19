"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { fetchBootstrap, fetchContentMap } from "@/lib/customer-api";
import { awaitAtLeast } from "@/lib/await-at-least";

type Bootstrap = Awaited<ReturnType<typeof fetchBootstrap>>;

type PolicyData = {
  map: Record<string, string>;
  bootstrap: Bootstrap | null;
  ready: boolean;
};

const PolicyDataContext = createContext<PolicyData | null>(null);

export function PolicyDataProvider({ children }: { children: ReactNode }) {
  const [map, setMap] = useState<Record<string, string>>({});
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void awaitAtLeast(Promise.all([fetchContentMap(), fetchBootstrap()]))
      .then(([content, boot]) => {
        setMap(content);
        setBootstrap(boot);
      })
      .catch(() => setMap({}))
      .finally(() => setReady(true));
  }, []);

  return (
    <PolicyDataContext.Provider value={{ map, bootstrap, ready }}>
      {children}
    </PolicyDataContext.Provider>
  );
}

export function usePolicyData() {
  const ctx = useContext(PolicyDataContext);
  if (!ctx) {
    throw new Error("usePolicyData must be used within PolicyDataProvider");
  }
  return ctx;
}
