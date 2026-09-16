# Shopify parity — Payments & Shipping

References:
- [Payments](https://help.shopify.com/en/manual/payments)
- [Shipping zones and rates](https://help.shopify.com/en/manual/fulfillment/setup/shipping-rates/setting-up-shipping-rates)

## Payments (Settings → Payments)

- Provider connection card (Razorpay replaces Shopify Payments)
- Enabled payment methods toggles
- Secrets remain env-only; UI shows status only

## Shipping (Settings → Shipping and delivery)

- Delhivery connection card (India carrier-calculated)
- Shipping profiles → zones → rates
- Pin serviceability test tool
- Fallback flat rates when carrier quote fails

## Razorpay multi-currency

- Charge in market currency when supported
- Fallback: INR charge + FX disclosure at checkout
