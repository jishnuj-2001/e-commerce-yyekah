"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import DocumentTitle from "@/components/document-title";
import { PolicyPageSkeleton } from "@/components/skeletons";
import { usePolicyData } from "@/components/policy-data";
import Presence from "@/components/presence";
import TabHeading from "@/components/tab-heading";
import { useMinHold } from "@/lib/await-at-least";
import { isPolicySlug, POLICY_NAV } from "@/lib/policy-nav";
import {
  applyPolicyTokens,
  policyDek,
  policyLiveLead,
} from "@/lib/policy-copy";

function PolicyBody({ text }: { text: string }) {
  return (
    <div className="prose-policy max-w-none text-[15px] leading-[1.7] text-ink/75">
      {text
        .split(/\n\n+/)
        .filter(Boolean)
        .map((block, i) => {
          const lines = block.split("\n").filter(Boolean);
          const isBullet = (l: string) =>
            /^[\u2022\u2023\u25E6\u2043\u2219•·▪▸–—\-]\s/.test(l) ||
            /^\d+\.\s/.test(l);
          const stripBullet = (l: string) =>
            l
              .replace(/^[\u2022\u2023\u25E6\u2043\u2219•·▪▸–—\-]\s*/, "")
              .replace(/^\d+\.\s*/, "");
          const headingThenList =
            lines.length > 1 &&
            !isBullet(lines[0]) &&
            lines[0].length < 48 &&
            lines.slice(1).every(isBullet);
          const isList = lines.every(isBullet);
          if (isList || headingThenList) {
            const items = headingThenList ? lines.slice(1) : lines;
            return (
              <div key={i}>
                {headingThenList ? (
                  <h2 className="mt-8 font-serif text-xl tracking-tight text-ink first:mt-0">
                    {lines[0]}
                  </h2>
                ) : null}
                <ul className="my-4 list-none space-y-2 pl-0">
                  {items.map((l, j) => (
                    <li key={j} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink/40" />
                      <span>{stripBullet(l)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }
          if (lines.length === 1 && lines[0].length < 40 && i > 0) {
            return (
              <h2
                key={i}
                className="mt-8 font-serif text-xl tracking-tight text-ink first:mt-0"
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
  );
}

function pathPolicySlug(pathname: string) {
  const last = pathname.split("/").filter(Boolean).pop() || "returns";
  return last === "policies" ? "returns" : last;
}

export default function PolicyView() {
  const pathname = usePathname();
  const slug = pathPolicySlug(pathname);
  const meta = POLICY_NAV.find((item) => item.slug === slug);
  const { map, bootstrap, ready } = usePolicyData();
  const holding = useMinHold(ready);
  const showSkel = !ready || holding;

  const dek = useMemo(
    () => (meta ? policyDek(slug, bootstrap) : null),
    [meta, slug, bootstrap],
  );

  const displayBody = useMemo(() => {
    if (!meta) return "";
    let cms = map[meta.contentKey]?.trim() || "";
    if (cms) {
      const firstLine = cms.split("\n")[0]?.trim() ?? "";
      if (firstLine.toLowerCase() === meta.title.toLowerCase()) {
        cms = cms.slice(cms.indexOf("\n") + 1).replace(/^\n+/, "").trim();
      }
    }
    const body = applyPolicyTokens(
      cms || (ready ? "Policy coming soon." : ""),
      bootstrap,
    );
    return [policyLiveLead(slug, bootstrap), body].filter(Boolean).join("\n\n");
  }, [meta, map, bootstrap, slug, ready]);

  if (!isPolicySlug(slug) || !meta) {
    return (
      <div className="py-16 text-center">
        <DocumentTitle title="Policy" />
        <h1 className="font-serif text-2xl text-ink">Policy not found</h1>
        <Link href="/policies/returns" className="cta-link mt-8 inline-flex">
          View returns
        </Link>
      </div>
    );
  }

  return (
    <div>
      <DocumentTitle title={meta.title} />
      <TabHeading
        childKey={slug}
        eyebrow="Legal"
        title={meta.title}
        dek={dek}
      />
      <Presence childKey={slug} variant="fade-up" mode="wait">
        {showSkel ? (
          <PolicyPageSkeleton />
        ) : (
          <section className="tab-panel">
            <article className="account-glass-card p-5 sm:p-6 md:p-8">
              <PolicyBody text={displayBody} />
            </article>
          </section>
        )}
      </Presence>
    </div>
  );
}
