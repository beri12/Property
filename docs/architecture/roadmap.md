# Roadmap & implementation checklist

Legend:
- ✅ done and tested
- 🟡 partial or scaffolded (see note)
- ⬜ not started

A feature is only marked ✅ when it works end to end against the database, not when a screen merely exists.

## Phase 1 — Foundation ✅

- ✅ Monorepo (npm workspaces): `apps/api`, `apps/mobile`, `packages/{shared,ui-tokens,api-client}`
- ✅ Shared types, Zod validation and the RBAC matrix
- ✅ Design tokens
- ✅ Auth:
  - ✅ register/login
  - ✅ JWT and rotating refresh tokens with reuse detection
  - ✅ email verification and password reset
  - ✅ phone OTP: verify, and passwordless sign-in
- 🟡 Social sign-in and MFA: not started (`mfaEnabled` column reserved)
- ✅ Users and profiles
- ✅ Organizations, members and roles, with tenant isolation
- ✅ Audit log (auth events, org/member/listing/billing changes)
- ✅ Prisma schema, migration and seed (reference data + opt-in demo data)

## Phase 2 — Marketplace

- ✅ Listings: create, update, publish, archive, soft delete
- ✅ Search:
  - ✅ full-text with prefix matching
  - ✅ filters: type, transaction, price per currency, beds, baths, area, furnishing, amenities, verified, featured
  - ✅ bounding box
  - ✅ sorting and cursor pagination
- ✅ Detail pages (by id or slug), view counter, similar listings
- ✅ Address privacy
- ✅ Favourites
- ✅ Inquiries and viewing requests, including guest inquiries
- 🟡 Image uploads: presigned S3/R2 upload, then server-side verification and attach. Needs bucket credentials. No thumbnail/resizing pipeline yet.
- 🟡 Maps: coordinates, bbox search and "open in Maps". No embedded map SDK or clustering yet; the provider choice is still open (Mapbox vs Google).
- ⬜ Saved searches, recently viewed, report listing, documents download
- ⬜ Featured-listing purchase flow (the `isFeatured` flag exists; credits are defined in entitlements)

## Phase 3 — SaaS subscriptions

- ✅ Plans, prices per currency and interval, and public `/plans`
- ✅ Entitlements enforced in the backend with advisory locks (listings, members, monthly leads)
- ✅ Trials (one per organization), checkout, coupons, invoices, payment history
- ✅ Lifecycle: active, then grace, then expired; cancel at period end; renewals; up/downgrades (no proration)
- ✅ Payment adapters:
  - ✅ Stripe (Checkout + verified webhooks)
  - ✅ Manual bank transfer with finance-admin confirmation
- 🟡 Telebirr and CBE Birr: webhook verification is written, checkout returns 501 until sandbox credentials are available (see [payments.md](../deployment/payments.md))
- ⬜ Billing dashboard UI (web), automatic card renewal, proration, tax/VAT

## Phase 4 — Developer portal ⬜

Projects, buildings, floors and units, availability, reservations and installment schedules. Needs new models: `Developer`, `DevelopmentProject`, `Building`, `BuildingFloor`, `PropertyUnit`, `UnitReservation`, `ConstructionUpdate`, `InstallmentSchedule`. The `maxProjects`/`maxUnits` entitlements are already defined.

## Phase 5 — Property management ⬜

Tenants, leases, rent schedules and payments, maintenance, expenses and reports.

## Phase 6 — Broker CRM ⬜

Leads pipeline (8 stages), activities, appointments, commissions and agent analytics. `PropertyInquiry` will feed the lead pipeline.

## Phase 7 — Mobile app

- ✅ Welcome/onboarding, Home, Explore (search + filters), Property details, Schedule viewing, Saved, Messages (inquiry history), Profile, Sign in, Sign up, Forgot password
- ✅ Loading, empty, error and success states; pull to refresh; infinite scroll; optimistic favourites
- ✅ SecureStore session, automatic token refresh, sign-out clears cached user data
- 🟡 Workspace dashboards on mobile: workspaces are listed, but the dashboards are not built
- ⬜ OTP and reset-password screens (the API exists), push notifications, saved searches, map view, i18n (Amharic/Arabic)
- ⬜ Mobile navigation tests (React Native Testing Library) and Maestro E2E

## Phase 8 — 3D & AR ⬜

360° viewer, GLB/glTF upload and validation, React Three Fiber viewer, WebXR, and native AR (needs a development build). `has3dModel` stays `false` until real assets exist.

## Phase 9 — AI ⬜

Natural-language search mapped onto the existing `propertySearchSchema` (the structured target already exists and is tested with the brief's example query), plus recommendations, description generation and an inquiry assistant. The AI may only use real database rows.

## Phase 10 — Internationalisation 🟡

- ✅ Country/currency reference data (ET, GB, IE, AE), per-country payment providers, currency-safe money handling, `locale` on profiles
- ⬜ Translation files (en/am/ar) and RTL, exchange-rate display, country-specific verification workflows

## Phase 11 — Admin & analytics 🟡

- ✅ Finance-admin manual payment confirmation endpoint
- ⬜ Admin dashboard, verification queues, moderation, MRR/ARR/churn, analytics events

## Phase 12 — Production readiness 🟡

- ✅ Helmet, CORS allow-list, rate limiting, validation everywhere, structured error format, audit log
- ✅ CI workflow (typecheck, lint, API tests with Postgres, Android bundle), Dockerfile, docker-compose, Nginx
- 🟡 The Docker image has not been built in this environment (no Docker daemon). Verify it in CI.
- ⬜ Redis-backed throttler for multi-instance deployments, error monitoring (Sentry), metrics, backups runbook, load tests

## Web app (Next.js) ⬜

Not yet scaffolded. It will consume `@estatex/api-client`, `@estatex/shared` and `@estatex/ui-tokens`, so it gets the same validation and design system.
