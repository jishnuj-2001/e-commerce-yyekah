# Settings business fit — India-origin D2C

Living reference for ops and compliance. YYEKAH is an India-origin, limited-collection D2C brand: one fulfillment origin, India as primary revenue market, international presentment as a controlled expansion layer.

## Architecture

| Pattern | Implementation |
|---------|----------------|
| India-primary market | `handle: india`, `isPrimary: true`, GST-inclusive pricing |
| Intl dormant by default | Markets seeded `INACTIVE` until export ops ready |
| Split tax/shipping | `MarketTaxSettings` + `ShippingProfile` per market |
| India checkout | Delhivery quotes; intl FLAT profiles + duties banner |
| GST invoices | CGST/SGST vs IGST from warehouse vs ship-to state |
| Consumer policies | E-Commerce Rules 2020 baseline in default policy copy |
| Grievance officer | `StoreSettings` → footer + `/policies/grievance` (live merge) |

## Field ownership

| Data | Owner tab | Impact |
|------|-----------|--------|
| Store identity, kill switches | General | Bootstrap, checkout gate |
| Brand/about | General | About page, footer |
| Feature toggles | Storefront | Reviews, interest, cookies |
| Policy prose | Content | `/policies/*` |
| Return windows, grievance | Policies | Footer, returns flow |
| GSTIN, PAN, legal address | Taxes | Invoices |
| India tax rate | Taxes (writes India market tax) | PDP, checkout, invoices |
| Intl duties | Markets → each intl market | Checkout banner |
| India shipping fallbacks | Shipping | Checkout when quote fails |
| Intl shipping rates | Markets → shipping profiles | Non-IN checkout |
| Warehouses | Locations | Allocation, GST origin |
| Payment labels | Payments | Checkout display |

## Compliance checklist (go-live)

- [ ] Real GSTIN/PAN on invoices — no TEST_SELLER in production
- [ ] Grievance officer in footer and `/policies/grievance` from same settings
- [ ] India market primary + ACTIVE; intl INACTIVE until export checklist complete
- [ ] India checkout: GST-inclusive copy; intl: duties disclaimer where `dutiesAtDelivery`
- [ ] Free shipping threshold applies to India only
- [ ] Published products have HSN + origin (run `npm run audit:products` in backend)
- [ ] IEC/LUT/AD code held with CA before activating export markets

## Export readiness (before activating US/UK/etc.)

1. IEC registered with DGFT
2. LUT filed on GST portal (if applicable)
3. AD code with bank for export proceeds
4. Shipping profile + zones + flat rates configured for target market
5. `dutiesAtDelivery` and tax flags reviewed per market
6. Phone dial codes supported for market countries (see Settings → Markets)

## Out of scope for software

- GSTR filing / e-invoice IRP
- Automated CSB-IV/V export filing
- Legal metrology label compliance (ops/process)
