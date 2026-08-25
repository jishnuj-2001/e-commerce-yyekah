# YYEKAH Console

Separate Next.js ops app on port **3001**. Brand-aligned mock UI (cream / ink / terracotta, Cormorant + Outfit).

```bash
cp .env.local.example .env.local
npm install
npm run dev
```

Open http://localhost:3001 — mock role sign-in.

## Screens (mock data)

| Route | Purpose |
|-------|---------|
| `/` | Dashboard — pack queue, recent orders |
| `/orders` | Orders desk + filters |
| `/orders/[id]` | Detail — status, tracking, notes |
| `/catalog` | Product cards |
| `/inventory` | SKU stock + adjust |
| `/customers` | Patron list |
| `/promotions` | Coupons |
| `/content` | Announcement / hero CMS |
| `/settings` | Shipping / payments placeholders |

Phase 2 will wire these to real admin APIs.
