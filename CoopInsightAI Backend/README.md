# CoopInsight AI — API

The Node.js / Express / TypeScript API for CoopInsight AI. It runs on
http://localhost:5000, with every endpoint under `/api`.

```bash
pnpm install
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET
psql -d coopinsight_ai -f src/db/schema.sql
pnpm migrate
pnpm seed                   # demo data — wipes existing data
pnpm dev
```

Setup, sign-in accounts and an overview of the system are in the
[main README](../README.md).
