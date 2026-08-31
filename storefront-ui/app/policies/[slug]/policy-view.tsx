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
        <Link href="/policies/returns" className="mt-4 inline-block text-sm text-ink">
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
    <main className="container-site py-12 md:py-16">
      <DocumentTitle title={meta.title} />
      <div className="mx-auto grid max-w-4xl gap-10 md:grid-cols-[180px_1fr]">
        <nav aria-label="Policies" className="animate-panel-in">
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
        <article className="animate-panel-in" style={{ animationDelay: "60ms" }}>
          <h1 className="font-serif text-3xl tracking-tight text-ink md:text-4xl">
            {meta.title}
          </h1>
          <div className="prose-policy mt-8 max-w-none text-[15px] leading-[1.7] text-ink/75">
            {(body || "")
              .split(/\n\n+/)
              .filter(Boolean)
              .map((block, i) => {
                const lines = block.split("\n").filter(Boolean);
                const isList = lines.every(
                  (l) =>
                    l.startsWith("•") ||
                    l.startsWith("-") ||
                    /^\d+\./.test(l),
                );
                if (isList) {
                  return (
                    <ul key={i} className="my-4 list-none space-y-2 pl-0">
                      {lines.map((l, j) => (
                        <li key={j} className="flex gap-2">
                          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink/40" />
                          <span>
                            {l.replace(/^[•\-]\s*/, "").replace(/^\d+\.\s*/, "")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  );
                }
                if (lines.length === 1 && lines[0].length < 40 && i > 0) {
                  return (
                    <h2
                      key={i}
                      className="mt-10 font-serif text-xl tracking-tight text-ink first:mt-0"
                    >
                      {lines[0]}
                    </h2>
                  );
                }
                return (
                  <p key={i} className="mt-4 whitespace-pre-line first:mt-0">
                    {block}
                  </p>
                );
              })}
          </div>
        </article>
      </div>
    </main>
  );
}
