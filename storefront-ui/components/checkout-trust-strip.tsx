import Link from "next/link";

type Props = {
  returnWindowDays?: number;
  className?: string;
};

export default function CheckoutTrustStrip({
  returnWindowDays = 7,
  className = "",
}: Props) {
  return (
    <div
      className={`space-y-2.5 text-[11px] leading-relaxed text-muted ${className}`}
    >
      <ul className="space-y-1">
        <li>Handcrafted to order · Dispatches in 2–4 working days</li>
        <li>
          Returns within {returnWindowDays} days of delivery ·{" "}
          <Link
            href="/policies/returns"
            className="text-terracotta underline-offset-2 hover:underline"
          >
            Return policy
          </Link>
        </li>
        <li>Inclusive of taxes · Secure payments via Razorpay</li>
      </ul>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[10px] uppercase tracking-[0.14em] text-ink/45"
        aria-hidden
      >
        <span>UPI</span>
        <span>·</span>
        <span>Cards</span>
        <span>·</span>
        <span>Netbanking</span>
        <span>·</span>
        <span>Wallets</span>
      </div>
    </div>
  );
}
