import { CouponAppliesTo, CouponType } from '@prisma/client';

export type CouponCopyInput = {
  code: string;
  label?: string | null;
  type: CouponType;
  value: number;
  minSubtotalPaise: number;
  usageLimit?: number | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  appliesTo: CouponAppliesTo;
  autoApply?: boolean;
  marketName?: string | null;
  collectionTitles?: string[];
  productNames?: string[];
};

function inr(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDay(d: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function headline(c: CouponCopyInput) {
  if (c.type === CouponType.PERCENT) return `${c.value}% off`;
  return `${inr(c.value)} off`;
}

function scopePhrase(c: CouponCopyInput) {
  switch (c.appliesTo) {
    case CouponAppliesTo.COLLECTION: {
      const titles = (c.collectionTitles ?? []).filter(Boolean);
      if (titles.length === 1) return `on ${titles[0]}`;
      if (titles.length > 1) return `on ${titles.length} collections`;
      return 'on selected collections';
    }
    case CouponAppliesTo.PRODUCTS: {
      const names = (c.productNames ?? []).filter(Boolean);
      if (names.length === 1) return `on ${names[0]}`;
      if (names.length > 1) return `on ${names.length} selected pieces`;
      return 'on selected pieces';
    }
    case CouponAppliesTo.CUSTOMERS:
      return 'for invited customers';
    default:
      return 'on your order';
  }
}

function datePhrase(c: CouponCopyInput) {
  if (c.startsAt && c.endsAt) {
    return `Valid ${fmtDay(c.startsAt)}–${fmtDay(c.endsAt)}`;
  }
  if (c.endsAt) return `Until ${fmtDay(c.endsAt)}`;
  if (c.startsAt) return `From ${fmtDay(c.startsAt)}`;
  return null;
}

/** Campaign / Offers / bar landing — always shop or home, never multi-collection URLs. */
export function shopHrefForCoupon(
  appliesTo: CouponAppliesTo,
  code: string,
): string {
  switch (appliesTo) {
    case CouponAppliesTo.CUSTOMERS:
      return '/';
    case CouponAppliesTo.PRODUCTS:
    case CouponAppliesTo.COLLECTION:
      return `/shop?offer=${encodeURIComponent(code)}`;
    default:
      return '/shop';
  }
}

export function shopCtaForCoupon(coupon: {
  appliesTo: CouponAppliesTo;
  code: string;
}): { ctaLabel: string; ctaHref: string } {
  switch (coupon.appliesTo) {
    case CouponAppliesTo.CUSTOMERS:
      return { ctaLabel: 'Visit YYEKAH', ctaHref: '/' };
    case CouponAppliesTo.PRODUCTS:
    case CouponAppliesTo.COLLECTION:
      return {
        ctaLabel: 'Shop the offer',
        ctaHref: shopHrefForCoupon(coupon.appliesTo, coupon.code),
      };
    default:
      return { ctaLabel: 'Shop', ctaHref: '/shop' };
  }
}

/** Shared storefront + campaign copy (auto-apply, never “use code”). */
export function formatCouponOfferCopy(c: CouponCopyInput) {
  const off = headline(c);
  let sentence = `${off} applies automatically at checkout ${scopePhrase(c)}`;
  if (c.minSubtotalPaise > 0) {
    sentence += ` when you spend ${inr(c.minSubtotalPaise)} or more`;
  }
  const extras = [
    datePhrase(c),
    c.marketName ? `${c.marketName} only` : null,
    c.usageLimit != null && c.usageLimit > 0
      ? `limited to ${c.usageLimit} ${c.usageLimit === 1 ? 'use' : 'uses'}`
      : null,
  ].filter((x): x is string => Boolean(x));
  if (extras.length) sentence += `. ${extras.join('. ')}`;
  sentence += '.';
  const publicLabel = c.label?.trim() || sentence.replace(/\.$/, '');
  const subjectName = c.label?.trim() || off;
  return {
    headline: off,
    publicLabel,
    emailSubject: `${subjectName} at YYEKAH`,
    emailBody: `Hello,\n\n${sentence} No code needed — the discount is applied at checkout.\n\nShop now and treat yourself to something lasting.\n\n— YYEKAH`,
  };
}
