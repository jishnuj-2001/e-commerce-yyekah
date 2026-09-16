# Razorpay multi-currency spike

## Test plan

1. Create Razorpay test order in INR (baseline — works today).
2. Attempt USD/EUR/GBP order create via `PaymentsService.createRazorpayOrder` with market currency.
3. Document Razorpay response: supported presentment vs charge currency.

## Fallback strategy (Shopify-aligned)

If Razorpay cannot charge in market presentment currency:

- **Charge in INR** (store primary currency) at checkout.
- Display conversion disclosure on storefront checkout (presentment vs charge).
- Store on order: `presentmentCurrency`, `chargeCurrency`, `fxRateUsed`.

## Feature flag

- `MARKETS_ENABLED` / `NEXT_PUBLIC_MARKETS_ENABLED` — when off, India-only INR checkout unchanged.

## Status

Spike documented; live multi-currency charge deferred until Razorpay account confirms supported currencies.
