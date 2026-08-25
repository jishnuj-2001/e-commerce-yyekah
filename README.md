# YYEKAH monorepo

Local development for Phase 0–1.

## Apps

| App | Folder | Port | Command |
|-----|--------|------|---------|
| Storefront | `storefront-ui/` | 3000 | `npm run dev` |
| Console | `console-ui/` | 3001 | `npm run dev` |
| API | `backend/` | 4000 | `npm run start:dev` |
| Infra | `infrastructure/` | — | `npx cdk synth` / `deploy` |

Docs: [`docs/README.md`](./docs/README.md)

## Quick start (Phase 1)

### 1. Database

```bash
docker compose up -d
```

Or set `DATABASE_URL` in `backend/.env` to a Neon Postgres connection string.

### 2. Backend

```bash
cd backend
cp .env.example .env   # if needed
npm install
npm run db:setup       # migrate + seed
npm run start:dev
```

- Health: http://localhost:4000/api/health  
- Catalog: http://localhost:4000/api/catalog/products  
- Admin me (mock): `GET /api/admin/me` with header `X-Mock-Role: OWNER`

### 3. Console (separate app)

```bash
cd console-ui
cp .env.local.example .env.local
npm install
npm run dev
```

Open http://localhost:3001 — mock sign-in by staff role.

### 4. Storefront

```bash
cd storefront-ui
# optional: set NEXT_PUBLIC_USE_API_CATALOG=true in .env.local
npm run dev
```

### 5. AWS CDK (when account ready)

```bash
cd infrastructure
npm install
npx cdk synth -c env=dev
# npx cdk deploy --all -c env=dev
```

After deploy, paste Cognito ids into `backend/.env` and set `AUTH_DISABLED=false`. Put Neon URL into Secrets Manager secret `yyekah/dev/neon-database-url`.

## Phase status

See [`docs/roadmap/phases.md`](./docs/roadmap/phases.md).
