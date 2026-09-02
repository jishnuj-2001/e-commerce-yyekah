# Shopify parity — Taxes and duties (India)

Reference: [Shopify Taxes](https://help.shopify.com/en/manual/taxes)

## Console route

**Settings → Taxes and duties** (`/settings/taxes`)

## Shopify → YYEKAH (India)

| Shopify Admin | YYEKAH |
|---------------|--------|
| Regions (collect tax in…) | **India** primary market card + other markets list |
| Tax registrations | **GSTIN**, **PAN**, legal entity + registered address |
| Include tax in product prices | **Prices include GST** → `MarketTaxSettings.taxInclusive` on India |
| Tax rates / overrides | Default GST % on India market; per-product **HSN + gstRateBps** in Catalog |
| Duties and import taxes | Per international market `dutiesAtDelivery` (Markets → Taxes) |
| Tax reports | Finance → GST CSVs (not GSTR filing) |

## India behaviour

- Catalog / bag prices are **GST-inclusive** when the toggle is on (normal India D2C).
- Tax invoices split **CGST+SGST** (same state) or **IGST** (inter-state) from warehouse place of supply vs ship-to.
- Default apparel rate often **5%**; set real HSN/rate on each product.
- This page does **not** replace your CA — exports only.

## Storefront representation

Market tax flags from `GET /api/markets` drive bag/checkout/PDP copy:

| Flag | Storefront |
|------|------------|
| `taxInclusive` | “Inclusive of all taxes” / GST trust lines |
| `dutiesAtDelivery` | “Import duties and taxes may apply on delivery” (never “all taxes included”) |
| Free shipping min (store INR settings) | **India only** — hidden for other markets |

## Acceptance

- [ ] GSTIN/PAN save and appear on invoice PDF
- [ ] Prices include GST persists on India market
- [ ] Default rate % updates India `MarketTaxSettings`
- [ ] Intl markets with duties at delivery listed under Duties section
- [ ] Link to Finance → GST works
- [ ] US Ship-to: bag/checkout do **not** say “Inclusive of all taxes”; duties banner / footnote shows instead
- [ ] US Ship-to: free-delivery progress bar hidden (no `$1,950` from INR threshold)
