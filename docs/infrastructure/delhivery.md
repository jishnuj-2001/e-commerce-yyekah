# Delhivery shipping (prod-parity hybrid)

Forward delivery uses the **same code path** in staging and production. Pickup and post-pickup scans can be simulated locally until Delhivery push webhooks are registered.

## Prerequisites (once per account)

1. Delhivery client account with API token (wallet balance ≥ **₹500** for **live** prepaid manifests only — not needed for sim pickup)
2. **`DELHIVERY_CLIENT`** — exact registered client name (case-sensitive). Staging TEST is often `bba663-JISHNUJ-do-B2C`. Wrong client → `shipment list contains no data`
3. **Pickup / ClientWarehouse** — staging TEST pickup is **`bba663-JISHNUJ-do-B2C`** (same string as client). Set via `DELHIVERY_PICKUP_NAME` and/or warehouse `shiprocketPickupName`
4. **Wallet** — only required when calling live prepaid **manifest** / pickup; skip while `DELHIVERY_SIM_PICKUP=true`
5. **Console → Warehouses** — map each YYEKAH warehouse 1:1 to a Delhivery facility via **`shiprocketPickupName`** (exact name, case-sensitive)
6. Primary warehouse pin drives serviceability `fromPin` and shipping charge estimates

## Env contract

| Variable | Dev / staging | Production |
|----------|---------------|------------|
| `SHIPPING_PROVIDER` | `delhivery` | `delhivery` |
| `DELHIVERY_BASE_URL` | `https://staging-express.delhivery.com` | **`https://track.delhivery.com`** |
| `DELHIVERY_API_TOKEN` | staging TEST token | prod token (must match base URL) |
| `DELHIVERY_CLIENT` | `bba663-JISHNUJ-do-B2C` | registered prod client |
| `DELHIVERY_PICKUP_NAME` | **`bba663-JISHNUJ-do-B2C`** (forces pickup) | leave blank — use warehouse field |
| `DELHIVERY_SIM_PICKUP` | `true` (default) | `false` when ready for live pickup |
| `DELHIVERY_SIM_AFTER_PICKUP` | `true` | `false` when push webhooks live |
| `DELHIVERY_WEBHOOK_TOKEN` | required for push | reject unsigned / unconfigured push |
| `DELHIVERY_AUTO_CREATE_WAREHOUSE` | `true` only if ClientWarehouse missing | `false` |
| `WEBHOOK_PUBLIC_URL` | local API origin | public API origin |

**Tracking (no WebSocket).** Live path is Delhivery **push** `POST /api/webhooks/delhivery/tracking` plus **Track API** `GET /api/v1/packages/json/?waybill=` (hydrated after waybill/pickup and when a shopper or admin loads a non-terminal AWB, throttled ~3 min). Simulator runs only when `DELHIVERY_SIM_AFTER_PICKUP=true`. Register the webhook in **Delhivery One** (panel, not an API): prefer `{API_ORIGIN}/api/webhooks/delhivery/tracking` with header `x-delhivery-token` (required in prod). Query `?token=` is allowed outside prod only. If `DELHIVERY_WEBHOOK_TOKEN` is unset, the webhook **rejects** all pushes (fail closed).

**Pickup resolution:** `DELHIVERY_PICKUP_NAME` (if set) → else order fulfillment warehouse `shiprocketPickupName`.

**Prod cutover:** clear `DELHIVERY_PICKUP_NAME`, change base URL + token + client, set `DELHIVERY_SIM_PICKUP=false` and `DELHIVERY_SIM_AFTER_PICKUP=false`.

Paste `DELHIVERY_API_TOKEN` into `backend/.env` (never commit). See [secrets.md](./secrets.md).

### AWS (ECS)

| Piece | Where |
|-------|--------|
| Token | Secrets Manager `yyekah/{env}/delhivery` → ECS `DELHIVERY_API_TOKEN` |
| Staging client / pickup / sim flags | CDK task env (non-prod defaults match table above) |
| GitHub | Environment secret `DELHIVERY_API_TOKEN` → Deploy · Dev updates SM |
| Local push | `.\scripts\put-delhivery-secret.ps1` |

**First deploy of this wiring:** merge → `Release_Dev` → Deploy · Dev with **Also run CDK** = true (creates SM + injects env), with `DELHIVERY_API_TOKEN` set on Environment `dev`.

## End-to-end flow

| Step | Delhivery API | YYEKAH |
|------|---------------|--------|
| Serviceability | `GET /c/api/pin-codes/json/` | `GET /api/shipping/serviceability` |
| Shipping estimate | Invoice Charges (`md=E` + `md=S`) | `GET /api/shipping/quote` / India checkout — **cheapest positive** of Express vs Surface; one shipping line; free ship when order ≥ Settings `freeShippingMinPaise` |
| Waybill + label | `POST /api/cmu/create.json` + packing slip | Pick & Pack → Generate waybill |
| Pickup | `POST /fm/request/new/` | **Simulated** when `DELHIVERY_SIM_PICKUP=true` |
| Tracking | Track API + push webhooks | Ingest scans into `ShipmentScan`; sim only when `DELHIVERY_SIM_*=true` |

### India checkout charge (cheapest of E/S)

- Calls `GET /api/kinko/v1/invoice/charges/.json` twice with `md=E` (Express) and `md=S` (Surface), same `o_pin` / `d_pin` / `cgm` / `pt=Pre-paid` / `ss=Delivered`.
- Customer is charged the **minimum positive** `total_amount` (no mode picker).
- If both fail or return `0`, falls back to Settings **`flatShippingPaise`**.
- **Staging often returns `0` for all charges** — use production `DELHIVERY_BASE_URL` + live token for real rupee estimates.
- Free delivery (India only): when cart after discount ≥ **`freeShippingMinPaise`**, charged shipping is `0` (list still stored for display).

**Serviceability vs free ship (India)** — independent steps:

1. Always check Delhivery `pin-codes` once per plan — unserviceable / embargo / prepaid-N → `canCheckout: false` (checkout shows why Pay is disabled).
2. Always quote `invoice_charges` for list price (when provider + token work).
3. Free-ship threshold only **zeros** the customer charge; it does not skip serviceability or the charge API.

### International (non-IN)

Express/MCP APIs do **not** quote foreign postal codes. Checkout uses **Market shipping profile FLAT** rates from Console → Markets. Free-ship threshold does **not** apply. Fulfillment: Cross Border portal + Manual AWB (see below).

**Can we ship? (parity with IN pin fail)**

| | India | Non-India |
|--|-------|-----------|
| Gate | Delhivery pin serviceability | Country in market + FLAT zone/rate exists |
| Postal | 6-digit PIN + carrier check | Format only — no Cross Border ZIP API |
| If blocked | `canCheckout: false` + CTA reason | Same pattern (“shipping not configured” / unavailable) |
| If allowed then carrier can’t fulfill | Rare after pin-codes | Ops: portal fails → cancel/refund (Manual AWB path); not auto-checked at checkout |

Until Cross Border API exists, selling non-IN means accepting FLAT payment and resolving unshippable ZIPs in ops.
```mermaid
flowchart LR
  WH[Warehouse shiprocketPickupName] --> Waybill[Create shipment]
  Waybill --> Label[Print label]
  Label --> Pickup{SIM_PICKUP?}
  Pickup -->|yes| SimPickup[Local PICKUP_SCHEDULED]
  Pickup -->|no| LivePickup["/fm/request/new/"]
  SimPickup --> SimScans[Delivery Simulator ~60s]
  LivePickup --> Webhooks[Delhivery push scans]
```

## Warehouse sync (BLR-01 / Test Warehouse)

Run after deploy to align BLR-01 with your Delhivery One facility and consolidate inventory:

```bash
cd backend
npx prisma migrate deploy
npm run warehouse:sync-delhivery
```

Fixture: `backend/prisma/fixtures/delhivery-test-warehouse.json`

## Console surfaces

- **Pick & Pack** — guided pick/pack sessions, waybill, ready for pickup
- **Delivery Simulator** (`/shipping/sim`) — active scan runs, force next/complete
- **Warehouses** — full Delhivery field map + duplicate facility name validation

## Manual AWB

Still available as outage fallback (default courier **Delhivery**).

## API integration help

[Delhivery 7-step integration](https://delhivery-express-api-doc.readme.io/reference/7-steps-of-integration.md) · [Client training sessions](https://help.delhivery.com/docs/client-training-engagement-sessions-1)

## Reverse / returns

YYEKAH Support approves a return, then:

| Market reverse mode | What happens |
|---------------------|----------------|
| **RVP** (India default) | `createReturnRvp` → fake `SIM-RVP-*` when `SHIPPING_PROVIDER=simulator` **or** `DELHIVERY_SIM_PICKUP=true`. Simulator then emits the **same scan payload** as live Delhivery (Manifested → Picked Up → In Transit → hub → Delivered). Last `DL` scan marks the ticket RECEIVED and **auto-creates Inventory Inward** for QA — same as production webhooks. Live reverse pickup only when sim flags are off. |
| **SELF_SHIP** (non-IN default) | Customer ships to warehouse; staff can email self-ship instructions. |
| **DISABLED** | Returns cannot be approved. |

RVP QC questions are sent only when the market policy `rvpQcEnabled` is on.

**Courier exchange (Delhivery REPL) is out of product scope.** Size/fit and “want exchange” are return + refund (or a separate goodwill order). Editions are not remade.

Warehouse QA is **Inventory Inward**, not Support inspect. After QA pass, Finance pays the refund (Razorpay or mock in dev).

**Dev simulator parity:** `SHIPPING_PROVIDER=simulator` (or `DELHIVERY_SIM_PICKUP=true`) creates a fake RVP AWB, then the delivery simulator posts Delhivery-shaped scans into `ingestDelhiveryPayload` — the same function live webhooks use. Do not skip inward; courier delivery is not stock. Console → Delivery simulator lists RVP runs (kind `RVP`); Force complete jumps to Delivered + inward.

**Warehouses:** only one location is `isActive` + `isPrimary` at a time. Create extras as standby, transfer available stock (Inventory → Transfer), then activate the new origin. RVP destination and return inward use the current active warehouse.

## Checklist before prod key

- [ ] Staging: `DELHIVERY_PICKUP_NAME=bba663-JISHNUJ-do-B2C` (or BLR-01 pickup name matches)
- [ ] Prod: clear pickup env override; warehouse `shiprocketPickupName` = exact Delhivery One facility
- [ ] Waybill returns real AWB + printable label
- [ ] Checkout shows Delhivery delivery charge (cheapest of Express/Surface) + free-delivery offset from default address PIN
- [ ] Pickup sim works (`DELHIVERY_SIM_PICKUP=true`) without calling `/fm/request/new/`
- [ ] Scans visible on console + storefront account order
- [ ] Delivered auto-updates (push webhook and/or Track API hydrate)
- [ ] Prod: `DELHIVERY_BASE_URL=https://track.delhivery.com` + matching token
- [ ] RVP sim: approve return → scans in Delivery simulator → Delivered → Inward receipt for QA
- [ ] Prod: `DELHIVERY_SIM_PICKUP=false` + `DELHIVERY_SIM_AFTER_PICKUP=false`
- [ ] Prod: `DELHIVERY_WEBHOOK_TOKEN` set; URL registered in Delhivery One

## Cross Border / international (ops — not domestic APIs)

Delhivery **Cross Border** is a separate product from the India B2C Express APIs wired in this repo (pincode serviceability, `invoice_charges` E/S cheapest quote, CMU). The Delhivery MCP / Express API set does **not** price US/UK ZIPs — **checkout shipping for non-IN is Market FLAT only** (Console → Markets → shipping profiles).

### Activate (Delhivery One)

1. Services → **Cross Border** → Activate  
2. Upload **IEC** + **TAN**; complete seller KYC  
3. Sign Cross Border agreement  
4. Create **international pickup** + seller; recharge **international wallet**  
5. Create International Orders in portal (HSN, invoice, INCO terms) or via Delhivery’s intl order flow when they provide API access  

Until then, YYEKAH uses **market flat shipping rates** + storefront `dutiesAtDelivery` disclosure (DDU/DAP). Do not claim “all taxes included” for those markets.

### Chargeable weight (grams)

| Concept | Practice |
|---------|----------|
| Dead weight | Package weight in **grams** (Delhivery `cgm` for domestic; intl portal uses kg/g per their form) |
| Volumetric | Typically `(L × W × H cm) / divisor` (confirm divisor with Delhivery Cross Border; often ~5000 domestic express) |
| Chargeable | `max(dead, volumetric)` |

**Today:** India checkout uses heuristic `max(250, qty × 250)` g; pick-pack can enter real grams (+ optional L/W/H). Catalog has **no** `weightG` / dimensions yet — add before live weight-based intl quotes (see Phase F).

### Storefront honesty

- India: free-ship bar + GST-inclusive copy when `taxInclusive`  
- Intl: no India free-ship threshold; show duties-may-apply when `dutiesAtDelivery`  
- Payable total = product + shipping only until true DDP
