/**
 * Force-refresh storefront policy CMS keys (competitor-style structured copy).
 *   npx ts-node --transpile-only prisma/patch-policies.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const POLICIES: Record<string, string> = {
  policy_returns: `Returns

Raise a return from Account → Orders within the live window shown above.

Eligible
• Unused items with original tags attached — not washed, worn, or altered
• Defective, damaged, or wrong items (always eligible — add photos on the request)
• Size / fit (return for a refund, then buy a different size as a new order)

Not eligible
• Items washed, worn, altered, or missing tags
• Final-sale / marked non-returnable pieces
• Exchanges — we do not swap sizes or styles

How to send it back
• Pack the piece as it was delivered
• Keep it ready at the delivery address — reverse pickup uses the order address
• After we approve, we book reverse pickup. Have it ready by the ship-by date. The courier may check unused and tagged
• Self-ship markets: ship to the warehouse we email you, then submit tracking (at least 5 characters) from your account
• We inspect on receipt. If the piece fails QA we close the return with no refund

Editions are not remade — return this piece and buy a different one if you want another size.`,
  policy_refunds: `Refunds

Approved refunds are credited to the original payment method within 5–7 banking days after we receive and inspect the return.

• Pre-ship cancels: refund starts as soon as the order is cancelled
• Partial returns: refund covers returned lines only
• Failed automatic refunds: write to support with your order id

Gift cards / store credit are only used when you chose that method at checkout.`,
  policy_shipping: `Shipping

Orders usually leave our atelier within 2–4 working days after confirmation. Editions ship in measured batches — not overnight restocks.

• Check delivery on the product page or at checkout with your 6-digit PIN for serviceability and ETA
• Free shipping applies when your bag meets the threshold shown in the store announcement
• Remote or non-serviceable PINs may be declined at checkout
• Tracking appears on your order once the carrier accepts the parcel

Delays around festivals or extreme weather can extend ETA; we update your order status when that happens.`,
  policy_privacy: `Privacy

We collect account, order, and delivery details to fulfil purchases, prevent fraud, and support you.

• We do not sell personal data
• Payment is processed by our payment partners; we do not store full card numbers
• Cookies / local storage keep your bag and session working
• Under the DPDP Act, you may request access or deletion via hello@yyekah.com

We keep order records as required for tax and consumer law.`,
  policy_terms: `Terms of use

By shopping at YYEKAH you agree to these terms and the policies published on this site.

• Prices are in INR and include applicable taxes unless stated otherwise
• Product photos and descriptions are careful but colour can vary by screen and natural dye
• Limited editions: when a size sells through it is not remade that season
• Title to goods passes on delivery to the address you provide
• Unlawful use of the site, scraping, or abuse of promotions may lead to account suspension

Governing law: India. Consumer disputes follow the Consumer Protection (E-Commerce) Rules, 2020.`,
  policy_grievance: `Grievance redressal

For complaints about an order, delivery, return, or refund:

1. Contact support from your order page or hello@yyekah.com
2. We acknowledge within 48 hours
3. We aim to resolve within one month

Grievance Officer details are listed in Settings / footer. You may also approach the consumer forum under applicable Indian law.`,
};

async function main() {
  for (const [key, value] of Object.entries(POLICIES)) {
    await prisma.siteContent.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
    console.log("updated", key);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
