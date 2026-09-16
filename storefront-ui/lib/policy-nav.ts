import type { ComponentType } from "react";
import {
  IconGrievance,
  IconJournal,
  IconRefund,
  IconReturns,
  IconShield,
  IconTruck,
} from "@/components/icons";

export const POLICY_SLUGS = [
  "returns",
  "refunds",
  "shipping",
  "privacy",
  "terms",
  "grievance",
] as const;

export type PolicySlug = (typeof POLICY_SLUGS)[number];

export const POLICY_NAV: {
  slug: PolicySlug;
  title: string;
  tab: string;
  contentKey: string;
  Icon: ComponentType<{ className?: string }>;
}[] = [
  {
    slug: "returns",
    title: "Returns",
    tab: "Returns",
    contentKey: "policy_returns",
    Icon: IconReturns,
  },
  {
    slug: "refunds",
    title: "Refunds",
    tab: "Refunds",
    contentKey: "policy_refunds",
    Icon: IconRefund,
  },
  {
    slug: "shipping",
    title: "Shipping",
    tab: "Shipping",
    contentKey: "policy_shipping",
    Icon: IconTruck,
  },
  {
    slug: "privacy",
    title: "Privacy",
    tab: "Privacy",
    contentKey: "policy_privacy",
    Icon: IconShield,
  },
  {
    slug: "terms",
    title: "Terms of use",
    tab: "Terms",
    contentKey: "policy_terms",
    Icon: IconJournal,
  },
  {
    slug: "grievance",
    title: "Grievance redressal",
    tab: "Grievance",
    contentKey: "policy_grievance",
    Icon: IconGrievance,
  },
];

export function isPolicySlug(value: string): value is PolicySlug {
  return (POLICY_SLUGS as readonly string[]).includes(value);
}
