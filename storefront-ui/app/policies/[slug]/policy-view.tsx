"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import DocumentTitle from "@/components/document-title";
import { PolicyPageSkeleton } from "@/components/skeletons";
import { fetchContentMap } from "@/lib/customer-api";

const SLUGS: Record<
  string,
  { title: string; contentKey: string }
> = {
  returns: { title: "Returns", contentKey: "policy_returns" },
  refunds: { title: "Refunds", contentKey: "policy_refunds" },
  shipping: { title: "Shipping", contentKey: "policy_shipping" },
  privacy: { title: "Privacy", contentKey: "policy_privacy" },
  terms: { title: "Terms of use", contentKey: "policy_terms" },
  grievance: { title: "Grievance redressal", contentKey: "policy_grievance" },
};

const NAV = Object.entries(SLUGS).map(([slug, meta]) => ({
  slug,
  title: meta.title,
}));

export default function PolicyView() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const meta = SLUGS[slug];
  const [body, setBody] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!meta) {
      setReady(true);
      return;
    }
    setReady(false);
    void fetchContentMap()
      .then((map) => {
        setBody(map[meta.contentKey]?.trim() || "Policy coming soon.");
      })
      .catch(() => setBody("Policy coming soon."))
      .finally(() => setReady(true));
  }, [meta]);

  if (!meta) {
    return (
      <main className="container-site page-enter py-16 text-center">
        <DocumentTitle title="Policy" />
        <h1 className="font-serif text-2xl text-ink">Policy not found</h1>
        <Link href="/policies/returns" className="mt-4 inline-block text-sm text-terracotta">
          View returns policy
        </Link>
      </main>
    );
  }

  if (!ready) {
    return (
      <>
        <DocumentTitle title={meta.title} />
        <PolicyPageSkeleton />
      </>
    );
  }

  return (
    <main className="container-site page-enter py-12 md:py-16">
      <DocumentTitle title={meta.title} />
      <div className="mx-auto grid max-w-4xl gap-10 md:grid-cols-[180px_1fr]">
        <nav aria-label="Policies">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted">
            Legal
          </p>
          <ul className="mt-3 space-y-2">
            {NAV.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/policies/${item.slug}`}
                  className={`text-sm transition ${
                    item.slug === slug
                      ? "font-medium text-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <article>
          <h1 className="font-serif text-3xl tracking-tight text-ink md:text-4xl">
            {meta.title}
          </h1>
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-ink-soft whitespace-pre-wrap">
            {body}
          </div>
        </article>
      </div>
    </main>
  );
}
