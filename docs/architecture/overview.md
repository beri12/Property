# Architecture

## System overview

```
 Mobile (Expo)  ─┐                         ┌─ PostgreSQL (Prisma)
 Web (Next.js*) ─┼─ HTTPS ─ Nginx/CF ─ API ┼─ Redis (BullMQ jobs, rate limits*)
 Partners*      ─┘           (NestJS)      ├─ S3 / Cloudflare R2 (media, presigned)
                                           └─ Payment providers (Stripe, Telebirr*, CBE Birr*, manual)
 * = planned
```

- **One REST API** (`/api/v1`) serves all clients. Responses are `{ data, meta? }`; errors are `{ error: { statusCode, code, message, details? } }`.
- **Shared contract.** `@estatex/shared` holds Zod schemas used by both the API (via `ZodPipe`) and the clients (via `react-hook-form` + `zodResolver`), so client-side and server-side validation never drift apart. Swagger is generated from the same schemas (`z.toJSONSchema`).
- **Modules** (`apps/api/src/modules`): `auth`, `users`, `organizations`, `properties` (+ search), `inquiries`, `subscriptions` (entitlements, billing, lifecycle), `payments` (provider adapters), `storage`, `notifications`, `audit` and `countries`. Each later phase adds its own module (developers/projects/units, tenants/leases, brokers/leads, AI, AR…) rather than growing existing ones.

## Multi-tenancy

- A tenant is an `Organization`. Users join organizations through `OrganizationMember` with an `OrgRole`.
- Org-scoped routes live under `/organizations/:orgId/...` and declare `@RequirePermissions(...)`.
- `OrgPermissionsGuard` (global):
  1. reads `orgId` **from the URL only**,
  2. loads the caller's membership from the DB,
  3. checks the role→permission matrix (`packages/shared/src/permissions.ts`),
  4. attaches `req.membership`.
- Non-members receive **404**, not 403, so organization IDs can't be enumerated.
- Services always add `organizationId` to `where` clauses for tenant-owned rows. Resource lookups use `findFirst({ id, organizationId })`, never `findUnique({ id })` alone.
- Fine-grained rules live in services. For example, `BROKER`/`SALES` may edit only listings assigned to them, and only the `OWNER` can create administrators.
- `test/tenancy.e2e-spec.ts` attempts cross-tenant access on every org-scoped route.

Platform staff roles (`SUPER_ADMIN`, `FINANCE_ADMIN`, …) are separate from org roles (`User.platformRole`, checked with `@RequirePlatformRole`).

## Authentication

| Mechanism | Detail |
| --- | --- |
| Passwords | Argon2id (19 MiB, t=2). Login against an unknown email still runs a hash, to equalise timing. |
| Access token | JWT, HS256, 15 min, `iss=estatex`, carries `sub` and `role` only. |
| Refresh token | 48-byte random value, stored as SHA-256, 30 days, **rotated on every use**. Reusing a rotated token revokes the whole token family (theft detection). Rotation is guarded so two concurrent refreshes cannot both succeed. |
| Email verification / password reset | Single-use hashed tokens (24 h / 1 h). A reset revokes all sessions. The forgot-password endpoint never reveals whether an account exists. |
| Phone OTP | 6 digits, hashed with the phone number, 10 min, max 5 attempts. Used to verify a phone and for passwordless sign-in on verified phones. |
| Rate limiting | Global 120/min/IP; credential endpoints 5–10/min. Switch to Redis-backed storage when running more than one instance. |

Not yet built: social sign-in and MFA. The `mfaEnabled` column is reserved for them.

## Subscriptions & entitlements

- Plans are stored in the database (`SubscriptionPlan` + `PlanPrice` per currency and interval). Entitlement keys are typed in `@estatex/shared` (`Entitlements`, `null` = unlimited).
- `EntitlementsService.getEntitlements(org)` resolves the subscription in force: trialing or active within its period, in grace, or canceled-but-paid. Anything else falls back to the Free plan.
- **Enforcement happens in the backend, inside a transaction holding `pg_advisory_xact_lock(hashtext(orgId))`**, so concurrent requests cannot exceed a quota (tested with 5 parallel publishes on a limit of 2).
- Enforced today:
  - **Active listings:** publishing consumes a slot; archiving frees it.
  - **Team members.**
  - **Monthly leads:** leads over quota are *stored but locked* (contact details hidden). A buyer's message is never lost, and locked leads unlock automatically after an upgrade.
- Lifecycle: an hourly job moves lapsed `ACTIVE` subscriptions into `GRACE_PERIOD` (7 days), then `EXPIRED`. Early renewals and downgrades start when the paid period ends; upgrades apply immediately (no proration yet).

## Payments

- `PaymentProviderAdapter` interface: `createCheckout`, `parseWebhook` (must verify cryptographically), and `supportedCurrencies`.
- Which providers are offered depends on the organization's country (`Country.paymentProviders`) and whether the adapter is configured. **Stripe is never offered in Ethiopia.**
- A `Payment` becomes `SUCCEEDED` only from a verified webhook or a finance admin's manual confirmation. Pending checkouts never grant entitlements.
- Webhooks are stored once (`unique(provider, eventId)`), so duplicate deliveries are acknowledged without reprocessing. Amount and currency are **reconciled** against what was charged; a mismatch leaves the payment pending and records an error. A provider can only settle payments created with that same provider.
- Checkout accepts an `Idempotency-Key` header.

## Money & currencies

- `Decimal(18,2)` plus an ISO-4217 code on every amount, and `CHECK (amount >= 0)` constraints.
- Amounts travel as decimal strings (`"14500000.00"`). Conversion to minor units uses integer string arithmetic (`toMinorUnits`).
- **Price filters require a currency.** The API refuses to compare prices across currencies. Display-only conversion will come with Phase 10, and will use explicitly stored rates.

## Privacy

- `hideExactAddress` (on by default): the public API drops the street line and rounds coordinates to about 1 km. The owning organization still sees exact values.
- An agent's phone is shown only if they opt in and the number is verified.
- `has3dModel` is `false` until a real GLB/glTF asset pipeline exists (Phase 8). The app never presents a photo as a 3D or AR experience.

## Mobile app

- Expo Router with `src/app` routes. Tabs are Home, Explore, Saved, Messages and Profile, behind a custom floating pill tab bar from the design.
- TanStack Query handles caching, with optimistic favourites and rollback on error.
- Tokens are stored in SecureStore (Keychain/Keystore); the web preview uses localStorage.
- `PressableLink` is used instead of `<Link asChild>` for cards: on web, `asChild` forwards styles directly to the DOM, where array styles crash and function styles are silently dropped.
- Styling is `StyleSheet` + `@estatex/ui-tokens`. NativeWind from the original brief is **not** adopted yet; see the ADR below.

## Architecture decision records (short form)

| # | Decision | Why |
| --- | --- | --- |
| 1 | npm workspaces monorepo (no Turborepo yet) | The repo already used npm; keeps the toolchain small. Turborepo can be added when build times justify it. |
| 2 | Zod as the single validation layer (API + clients) instead of class-validator | One schema per contract, shared types, and Swagger generated from it. |
| 3 | Plain `tsc` build for the API, Vitest + SWC for tests | NestJS 12 ships ESM-only (uses `import.meta`), which Jest's CommonJS runtime cannot load. SWC keeps decorator metadata. |
| 4 | Location columns on `Property` instead of a separate `PropertyLocation` table | Strict 1:1 relationship; search stays join-free and indexable. |
| 5 | PostgreSQL full-text search (generated `tsvector`, `simple` config, GIN) | Works for English, Amharic and Arabic without extra infrastructure. Meilisearch/OpenSearch can replace it behind `PropertySearchService` when needed. |
| 6 | Subscription payments are one-off charges per period across all providers | Ethiopian mobile money has no card-on-file recurring billing; this gives one renewal flow for every market. Stripe Billing can be added for card markets later. |
| 7 | Mobile styling with `StyleSheet` + tokens (NativeWind deferred) | Expo SDK 58 / RN 0.88 compatibility of NativeWind could not be verified offline. Tokens are framework-neutral, so switching later is mechanical. |
| 8 | Brand palette follows the supplied mockup (forest green, ivory, charcoal, champagne accent) | Explicit visual reference. Rebrand by editing `packages/ui-tokens`. |
