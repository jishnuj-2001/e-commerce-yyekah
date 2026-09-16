# Shopify parity — Markets

Reference: [Getting started with markets](https://help.shopify.com/en/manual/markets/getting-started)

## Admin flow

1. **Markets list** — name, status (Active/Inactive), countries, currency
2. **Add market** — name, countries/regions, currency, create as Inactive
3. **Market detail tabs** — Overview, Pricing, Products and pricing, Shipping, Taxes
4. **Primary market** — one only; cannot delete
5. **Backup region** — fallback when visitor country matches no active market

## Acceptance

- [ ] Country must be in active market before checkout
- [ ] Inactive markets hidden from storefront selector
- [ ] Per-market pricing strategies: automatic / fixed rate / manual
- [ ] Seed: India (primary ACTIVE), US/UK/Europe INACTIVE
