# Database

PostgreSQL 16 via Prisma 7. The schema is in `apps/api/prisma/schema.prisma` and migrations are in `apps/api/prisma/migrations`. The client is generated into `apps/api/src/generated/prisma`, which is git-ignored and created by `postinstall`.

## Entities (Phases 1–3)

| Group | Models |
| --- | --- |
| Reference | `Country` (default currency, locales, time zone, enabled payment providers), `Currency` |
| Identity | `User`, `UserProfile`, `RefreshToken` (hashed, rotation family), `VerificationToken` (email verification, password reset, phone OTP; hashed) |
| Tenancy | `Organization`, `OrganizationMember` (composite PK, `OrgRole`) |
| Marketplace | `Property` (location columns inline, generated `searchVector`), `PropertyImage`, `PropertyFavorite`, `PropertyInquiry` |
| Billing | `SubscriptionPlan` (entitlements JSON), `PlanPrice` (per currency × interval), `Subscription`, `Invoice`, `Payment` (idempotency key, `unique(provider, providerRef)`), `PaymentWebhookEvent` (`unique(provider, eventId)`), `Coupon` |
| Audit | `AuditLog` |

Conventions:
- UUID primary keys.
- `createdAt`/`updatedAt` on every table.
- `deletedAt` soft delete on `User`, `Organization` and `Property`.
- Money is `Decimal(18,2)` plus a `Char(3)` currency, with `CHECK (>= 0)`.
- Indexes cover tenant scoping (`organizationId, …`), search filters, sort keys (`status, price` and `status, publishedAt`) and geo (`latitude, longitude`).

## Full-text search

`Property.searchVector` is a **generated column**, defined in the init migration:

```sql
setweight(to_tsvector('simple', title), 'A') ||
setweight(to_tsvector('simple', city || ' ' || neighborhood), 'B') ||
setweight(to_tsvector('simple', description), 'C')
```

It has a GIN index. The `simple` configuration does no stemming, which keeps it language-neutral for English, Amharic and Arabic. Queries are built as prefix terms (`modern:* & villa:*`) from Unicode letters and digits only, which rules out tsquery injection.

⚠️ **Prisma limitation:** Prisma cannot describe generated columns, so `prisma migrate dev` will propose `ALTER COLUMN "searchVector" DROP DEFAULT` in every new migration. **Delete that line** from new migration files before applying them. The GIN index itself is declared in the schema (`@@index([searchVector], type: Gin)`), so Prisma won't try to drop it.

## Workflow

```bash
npm run prisma:migrate -w @estatex/api -- --name <change>   # create + apply (development)
```

```bash
npm run prisma:deploy -w @estatex/api                       # apply pending migrations (CI / production)
```

```bash
npm run db:seed -w @estatex/api                             # idempotent reference data
```

```bash
SEED_DEMO=true npm run db:seed -w @estatex/api              # + demo agency and sample listings (refused in production)
```

Tests use a separate database whose name **must end in `_test`**; the test harness refuses to run otherwise. It applies migrations with `migrate deploy`, which is non-destructive, and truncates tenant tables between suites.

## Backups

Production must use point-in-time recovery: a managed Postgres with PITR, or WAL archiving with `pgBackRest`. Take nightly logical dumps for long-term retention, and test restores quarterly. See [deployment](../deployment/README.md).
