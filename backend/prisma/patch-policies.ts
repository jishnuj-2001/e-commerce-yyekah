/**
 * Force-refresh storefront policy CMS keys.
 *   npx ts-node --transpile-only prisma/patch-policies.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const POLICIES: Record<string, string> = {
  policy_returns: `Returns

Raise a return from Account → Orders within {{return_window}} of delivery.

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
• {{reverse_how}}
• Send the parcel back within {{ship_back}} of approval
• We inspect on receipt. If the piece fails QA we close the return with no refund

Editions are not remade — return this piece and buy a different one if you want another size.`,
  policy_refunds: `Refunds

Approved refunds go back to the original payment method within 5–7 banking days after we receive the parcel and it passes QC.

• Unpaid checkouts: released as soon as you cancel
• Paid orders before dispatch: open a cancel request from the order — support confirms, then we refund
• Partial returns: refund covers returned lines only
• Failed automatic refunds: write to {{support_email}} with your order id

Gift cards / store credit are only used when you chose that method at checkout.`,
  policy_shipping: `Shipping

Orders usually leave our atelier within 2–4 working days after confirmation. Editions ship in measured batches — not overnight restocks.

• Check delivery on the product page or at checkout with your PIN
• Free shipping applies when your bag reaches {{free_shipping}}
• Remote or non-serviceable PINs may be declined at checkout
• Tracking appears on your order once the carrier accepts the parcel
• Other markets use the rate shown at checkout

Delays around festivals or extreme weather can extend ETA; we update your order status when that happens.`,
  policy_privacy: `Privacy

We collect account, order, and delivery details to fulfil purchases, prevent fraud, and support you.

• We do not sell personal data
• Sign-in is an email one-time code — we do not set a shop password
• Payments are processed at checkout; we do not store full card numbers
• Delivery partners receive the address needed to ship
• Essential cookies keep you signed in and remember your bag; we do not run advertising pixels
• You may request access or deletion via {{support_email}}

We keep order records as required for tax and consumer law.`,
  policy_terms: `Terms of use

By shopping at YYEKAH you agree to these terms and the policies published on this site.

• Prices include applicable taxes where shown
• Checkout methods: {{payments}}
• Product photos and descriptions are careful but colour can vary by screen and natural dye
• Limited editions: when a size sells through it is not remade that season
• We refund — we do not exchange sizes or styles
• Title to goods passes on delivery to the address you provide
• Unlawful use of the site, scraping, or abuse of promotions may lead to account suspension
• Seller: {{seller}}

Governing law: India. Consumer disputes follow the Consumer Protection (E-Commerce) Rules, 2020.`,
  policy_grievance: `Grievance redressal

For complaints about an order, delivery, return, or refund:

1. Open a ticket from Account → Orders or email {{support_email}}
2. We acknowledge within 48 hours
3. We aim to resolve within one month

Officer details for this shop are listed above. You may also approach the consumer forum under applicable Indian law.`,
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
