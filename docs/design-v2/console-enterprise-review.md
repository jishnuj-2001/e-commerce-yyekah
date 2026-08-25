# Console enterprise mockups — review

Direction: **ops software**, not storefront. Cool gray canvas, slate sidebar, IBM Plex, terracotta only on primary actions.

These are AI mockups for **direction review**. Labels may be slightly garbled; treat layout, density, and color as the signal.

Files live in this folder (`console-ent-*.png`).

## Tokens to judge against

| Role | Value |
|------|--------|
| Canvas | `#F4F5F7` |
| Surface | `#FFFFFF` |
| Sidebar | `#0B1220` |
| Ink | `#0F172A` |
| Accent (CTA only) | `#C45C3E` |
| Success / warning / danger / info | `#059669` / `#D97706` / `#DC2626` / `#2563EB` |
| Radius | 8px controls, 10px panels |

Reject if a screen feels cream/atelier, uses display serif, or washes terracotta across the page.

## Screens

| File | What to review |
|------|----------------|
| `console-ent-kit.png` | Buttons, fields, badges, table, tiles — the whole kit |
| `console-ent-login.png` | Centered card on slate. No split fashion plate |
| `console-ent-logout.png` | Confirm modal: Cancel + red Sign out |
| `console-ent-dashboard.png` | **New home.** Filter bar (presets + custom dates). Live “now” tiles vs period KPIs. Charts + tables. No separate Today/Analytics |
| `console-ent-orders.png` | Status filter + dense table + semantic pills |
| `console-ent-pick-pack.png` | Queue list + right inspector actions |
| `console-ent-catalog.png` | Table + right edit drawer (not a boutique PDP) |
| `console-ent-inventory.png` | Tabs + SKU table + ± adjust |
| `console-ent-support.png` | Inbox split: list + thread + RMA actions |
| `console-ent-promotions.png` | Tabs + coupon table |
| `console-ent-content.png` | Section nav + form + sticky save |
| `console-ent-finance.png` | In/Out/Net + expense + ledger |

## Same chrome, not mocked as unique art

Warehouses, customers, order detail, media, master data, reviews, announcements, profile follow the same sidebar + topbar + table/form/split patterns as orders / pick-pack / content.

## Nav change

**Dashboard** replaces Today + Analytics. `/analytics` will redirect to `/` after implementation.

## Review ask

Call out anything to change before build: sidebar density, dashboard filter placement, catalog drawer vs full-page editor, login card vs other auth layout.
