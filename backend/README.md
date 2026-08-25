# YYEKAH API

NestJS modular monolith. See [`../docs/architecture/system-design.md`](../docs/architecture/system-design.md).

```bash
# with Docker Desktop running, from repo root:
docker compose up -d

cp .env.example .env
npm install
npm run db:setup
npm run start:dev
```

API base: `http://localhost:4000/api`
