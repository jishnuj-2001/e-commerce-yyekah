# Console design plan — YYEKAH

The console is the **operating system of the brand**: handle and track everything that is not the shopper storefront. Visual language is **modern professional ops** (dense, clear, icon-led) — not a second marketing site. Storefront keeps the heritage “Quiet Atelier” vibe; console stays calm ink + paper with terracotta only for primary actions.

---

## Product lines (always visible in catalog)

| Line | Meaning | Console signal |
|------|---------|----------------|
| **Originals** | Our designs → fabric/trims → CMT → sell | Label / `Originals` |
| **Selects** | Pieces we pick and curate | Label / `Selects` |

---

## Two horizons

### Horizon A — Linked to storefront + production (build first)

Everything that must stay truthful with what customers see and what leaves the studio.

| Area | Why it exists | Storefront / production link |
|------|---------------|------------------------------|
| **Dashboard** | Today’s truth | To-pack, revenue, low stock, stuck payments |
| **Orders** | Daily driver | Pack → ship → tracking on account/order |
| **Catalog** | Sellable truth | Originals / Selects, attributes, publish → shop |
| **Media** | Imagery | Product + CMS images |
| **Inventory** | Stock truth | On-hand / reserved / available → PDP & checkout |
| **Master data** | Taxonomy | Categories, attributes, options → filters & PDP |
| **Content / merch** | Storefront without deploy | Home, Craft, Journal, announcement, featured lists |
| **Promotions** | Offers | Coupons & sale windows → checkout |
| **Customers** | Light CRM | Orders, notes — not full marketing CRM |
| **Settings** | Store ops | Shipping, support, GSTIN, return window, staff roles |
| **Support** | RMA / tickets | Returns, refunds, customer threads |
| **Finance** | Ops cashflow | Ledger IN/OUT, expense approvals |

**Deferred (clothing backlog):** exchanges-first, prepaid return labels, promo full edit, merch product picker, reviews moderation, Razorpay settlement reconcile.

**Success (Horizon A):** add product → publish → order → pack/ship with tracking → adjust stock → change homepage — no spreadsheets.

### Horizon B — Deeper business (after A is solid)

Not “more ops buttons” — **run the business**: cost, supply, make, and margin.

| Area | Intent |
|------|--------|
| **Vendors** | Material, CMT, wholesale Selects suppliers + lead times |
| **BOM** | Fabric + trims + wastage for Originals |
| **Work orders** | CMT: issue material → WIP → receive FG |
| **Purchase orders** | Materials + Selects wholesale |
| **Goods receipt / QC** | Into inventory with QC notes |
| **Landed cost** | True unit cost → margin on orders |
| **Returns / RTO** | Restock + refund state |
| **Exports / audit** | CSV, staff action log |
| **Comms templates** | WhatsApp / email (later) |

Horizon B stays **out of the primary nav** until A is dogfooded; enter via a **Business** section.

---

## Information architecture (proposed)

```
Today (Dashboard)
Orders
Catalog          → Products | Media | Master data
Inventory        → Stock | Adjustments | Goods in (lite)
Storefront       → Content | Merchandising | Promotions
Customers
Business ▸       → Vendors | BOM | Work orders | POs | Costs   (Horizon B)
Settings         → Store | Shipping | Staff | Roles
```

Roles (unchanged): `OWNER` · `ADMIN` · `OPS` · `VIEWER`.

---

## UX principles (console)

1. **Orders-first** — open console → pack queue  
2. **Storefront parity** — publish state and stock never lie to the shop  
3. **Originals vs Selects** — always labeled; production paths differ later  
4. **Dense but scannable** — tables, filters, status chips, icon+label nav  
5. **Few clicks** — status + tracking without modal mazes  
6. **Safe** — confirm destructive; role gates; `dev` / `prod` badge  
7. **Mobile-usable packing** — OPS on phone in studio  

---

## Visual direction (design)

| Token | Use |
|-------|-----|
| Ink `#1A2332` | Sidebar, headings |
| Paper `#F7F4EF` / white panels | Canvas |
| Line `#E5DFD6` | Borders |
| Terracotta `#C45C3E` | Primary CTA only |
| Brass `#B08D57` | Focus / secondary accent sparingly |
| Status greens / ambers | Paid, packed, low stock — functional, not decorative |

- Left **icon rail + labels** (collapsible)  
- Top bar: search, env badge, user  
- Data-heavy screens: sticky filters, row actions, empty states with next action  
- Distinct from storefront calligraphy/hero marketing  

---

## Mockups

See `docs/design-v2/console-*.png` (v1 set).

| Screen | File |
|--------|------|
| Shell + Today | `console-v1-dashboard.png` |
| Orders desk | `console-v1-orders.png` |
| Catalog | `console-v1-catalog.png` |
| Inventory / goods-in | `console-v1-inventory.png` |
| Storefront CMS | `console-v1-storefront.png` |
| Business (Horizon B preview) | `console-v1-business.png` |
