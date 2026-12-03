# EstateX

Multi-tenant real estate marketplace and SaaS platform. It launches in Ethiopia, and the architecture is ready for the UK, Ireland and the UAE.

> **Status:** Phases 1–3 (foundation, marketplace and subscription core) are implemented, tested end to end, and running on a working mobile app. Phases 4–12 are planned; see [docs/architecture/roadmap.md](docs/architecture/roadmap.md) for an honest phase-by-phase checklist.

## What works today

| Area | Implemented |
| --- | --- |
| **Auth** | Email/password (Argon2id). JWT access tokens with rotating refresh tokens and stolen-token reuse detection. Email verification, password reset, phone OTP for verification and passwordless sign-in. Rate limiting and audit log. |
| **Tenancy & RBAC** | Organizations and members with 8 org roles. A server-side permission guard. Every tenant query is scoped by `organizationId`, so non-members get 404s and cannot probe other organizations. |
| **Marketplace** | Listings CRUD and publishing. Full-text search (language-neutral, prefix matching) with filters: type, transaction, price (per currency), bedrooms, area, amenities, map bounding box. Cursor pagination. Address privacy, favourites, similar listings, inquiries and viewing requests. Presigned S3/R2 image uploads. |
| **Subscriptions** | Plans with per-currency prices, enforced server-side under advisory locks (listings, team members, monthly leads). Trials, checkout, coupons and invoices. Grace periods and expiry. Payment-provider adapters: Stripe and manual bank transfer working; Telebirr and CBE Birr scaffolded. Signature-verified, idempotent, reconciled webhooks. |
| **Mobile app** | Expo SDK 58 + Expo Router. Welcome, Home, Explore (search and filters), Property details, Schedule viewing, Saved, Messages (your inquiries), Profile, plus Sign in, Sign up and Forgot password. All screens use live API data. |

## Repository layout

```
apps/
  api/        NestJS 12 REST API · Prisma 7 · PostgreSQL · Redis/BullMQ
  mobile/     Expo SDK 58 · React Native 0.88 · Expo Router · TanStack Query
packages/
  shared/     Domain enums, Zod schemas (validation shared by API + clients), RBAC matrix, plan entitlements
  ui-tokens/  Design tokens (colours, type, spacing, radius, shadows, motion)
  api-client/ Typed fetch client with single-flight token refresh
infrastructure/
  docker/     API Dockerfile, docker-compose (Postgres, Redis, API, Nginx)
  nginx/      Reverse-proxy config
docs/         Architecture, API, database, deployment
```

`apps/web` (Next.js) is planned and not built yet; see the roadmap.

## Quick start

Requirements: Node 22+, PostgreSQL 16, and Redis 7. Redis is optional when `NOTIFICATIONS_INLINE=true`.

```bash
npm install
```

```bash
npm run build:packages
```

```bash
cp apps/api/.env.example apps/api/.env   # then set DATABASE_URL / TEST_DATABASE_URL (your Postgres password) and JWT_ACCESS_SECRET
```

```bash
npm run prisma:migrate -w @estatex/api   # apply migrations to DATABASE_URL
```

```bash
SEED_DEMO=true npm run db:seed -w @estatex/api   # reference data + clearly-labelled demo listings
```

```bash
npm run dev:api        # http://localhost:4000/api/v1 · Swagger at http://localhost:4000/api/docs
```

```bash
cp apps/mobile/.env.example apps/mobile/.env
npm run dev:mobile     # Expo dev server (press i / a / w)
```

Demo login (seeded only when `SEED_DEMO=true`): `demo.agent@estatex.dev` / `DemoAgent2026!`.

Alternatively, run everything in Docker: `docker compose -f infrastructure/docker/docker-compose.yml up --build`.

## Quality gates

```bash
npm run typecheck    # all workspaces
```

```bash
npm run lint         # all workspaces
```

```bash
npm test -w @estatex/api   # 63 unit + e2e tests against a real PostgreSQL test DB (name must end in _test)
```

The e2e suite covers:
- auth flows, including refresh-token reuse detection and concurrent refresh
- tenant isolation across every org-scoped route
- RBAC
- subscription limits, including concurrent publish races
- Stripe webhook signatures, idempotency and reconciliation
- the subscription lifecycle
- lead quotas
- search, pagination and address privacy

## Documentation

- [Architecture & decisions](docs/architecture/overview.md)
- [Roadmap / phase checklist](docs/architecture/roadmap.md)
- [API reference](docs/api/README.md)
- [Database](docs/database/README.md)
- [Configuration & deployment](docs/deployment/README.md)
- [Payments go-live checklist](docs/deployment/payments.md)
