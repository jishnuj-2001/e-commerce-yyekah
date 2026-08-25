# Console UI — product scope

The console is the **operating system of the brand**: everything that is not the customer-facing shop. At 0–100 orders/day it should let three people (or one founder + helpers) run catalog, stock, packing, shipping, promos, and site content without spreadsheets.

## Separate application

`console-ui` is its **own Next.js app** (own folder, own deploy, own domain such as `console.yyekah.com`). It is not an `/admin` section of `storefront-ui`.

| | Storefront | Console |
|--|------------|---------|
| Package | `storefront-ui/` | `console-ui/` |
| Users | Shoppers | Staff |
| Hosting | Separate | Separate |
| Cognito client | Storefront | Console |

Stack intent: Next.js, Cognito staff login, calls **admin APIs** on the shared backend only.

---

## Roles

| Role | Can do |
|------|--------|
| `OWNER` | Everything + billing/settings |
| `ADMIN` | Catalog, orders, promos, CMS, staff invite |
| `OPS` | Orders, packing, shipping, stock adjust |
| `VIEWER` | Read-only dashboards and order lookup |

---

## Module map (build in this order)

### 1. Auth & shell (P0)

- Cognito login (staff pool / groups)
- App shell: nav, role-gated routes, empty states
- Environment badge (`dev` / `prod`)

### 2. Orders desk (P0) — daily driver

- List: filters by status, date, payment, channel
- Detail: line items, customer, address, payment, timeline
- Actions: confirm, mark packed, add tracking, cancel (rules), internal notes
- Print packing slip / invoice (simple PDF)
- Search by order id, phone, email

At ≤100 orders/day this screen is ~80% of console usage.

### 3. Catalog (P0)

- Products: create/edit, draft/publish, craft tags, Originals flag
- Variants: size/color/SKU, price, compare-at, weight
- Collections & curated lists (Handpicked, shop filters)
- Bulk publish / unpublish
- SEO fields (slug, title, description) — light

### 4. Inventory (P0)

- On-hand per SKU, low-stock threshold
- Adjustments with reason (received, damaged, recount)
- Reservation visibility (held by unpaid/open carts if implemented)
- Originals: enforce stock ≤ 1 UX

### 5. Media library (P0)

- Upload to S3 via presigned URL
- Attach images to products / CMS blocks
- Basic alt text; no heavy DAM needed

### 6. Customers (P1)

- Search customer, view orders, addresses
- Staff notes (VIP, sizing, return history)
- No full CRM until needed

### 7. Promotions (P1)

- Coupons: code, %, fixed, min cart, usage limits, dates
- Collection / site-wide sale windows
- Disable from console without deploy

### 8. CMS / storefront content (P1)

- Announcement bar text
- Home hero / story blocks
- About & brand pages sections
- Featured collections / Handpicked order
- Offers page content

Goal: marketing can change the storefront **without** engineering.

### 9. Shipping & settings (P1)

- Shipping zones / flat rates (India-first: metro / rest / COD rules)
- Store settings: GSTIN display, support email/phone, COD on/off
- Courier list + default for packing UI

### 10. Dashboard (P1, thin)

- Today’s orders, revenue, to-pack count, low stock
- No heavy BI — link out later if needed

### 11. Returns & refunds (P2)

- Return request, approve, refund status, restock
- RTO handling

### 12. Growth extras (P2+)

- Artisan / maker records linked to SKUs
- Purchase / production batches (made-to-order)
- WhatsApp / SMS templates
- Export CSV (orders, catalog)
- Audit log of staff actions

---

## What console is *not* (early)

- Full accounting / Tally replacement
- Multi-brand marketplace admin
- Customer chat inbox (use WhatsApp Business separately at first)
- Complex warehouse bin locations

---

## UX principles for a tiny ops team

1. **Orders first** — open console → see what to pack today  
2. **Few clicks** — status changes + tracking without modal mazes  
3. **Safe defaults** — confirm destructive actions; role gates  
4. **Mobile-usable packing** — OPS may use a phone in the studio  
5. **Match brand lightly** — calm admin UI; not a second marketing site  

---

## Suggested IA (nav)

```
Dashboard
Orders
Catalog → Products | Collections | Media
Inventory
Customers
Promotions
Content (CMS)
Settings → Shipping | Store | Staff
```

---

## Success criteria (Phase 1)

A founder can:

1. Add a product with images and stock  
2. Publish it to the storefront  
3. Receive an order and pack/ship it with tracking  
4. Run a coupon for a weekend sale  
5. Change the homepage announcement  

…all from `console-ui`, with no direct DB edits.

---

## Taxonomy cheat-sheet

How catalog flags map to storefront surfaces:

| Signal | Where set | Storefront effect |
|--------|-----------|-------------------|
| `isOriginal = true` | Catalog product form | Atelier one-offs on **/originals** |
| Badge `HANDPICKED` | Catalog badge field | Handpicked ribbon on cards/PDP |
| Content `merch_handpicked` | Content CMS (JSON id array) | Curated order for **/handpicked** (and home strip) |
| Content `merch_home_featured` | Content CMS (JSON id array) | Featured order on home |
| `category` | Catalog taxonomy | Product type filters / Shop nav (`/shop?category=`) |

Paste merch lists as JSON arrays of product ids, e.g. `["cuid1","cuid2"]`.
