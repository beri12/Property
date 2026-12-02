# Configuration & deployment

## Environment variables (API)

`apps/api/.env.example` is the full list. The API validates its environment at boot and refuses to start with invalid configuration. It also refuses development-only settings in production, such as the `log` notification transport or disabled rate limiting.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `REDIS_URL` | ✅ unless `NOTIFICATIONS_INLINE=true` | BullMQ notification queue |
| `JWT_ACCESS_SECRET` | ✅ | ≥ 32 chars; `openssl rand -base64 48`. Rotating it signs everyone out of their access tokens; refresh tokens keep working. |
| `CORS_ORIGINS` | ✅ | Comma-separated web origins |
| `PUBLIC_WEB_URL` | ✅ | Used in email links and payment return URLs |
| `S3_*` | for image uploads | AWS S3 or Cloudflare R2 (`S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`, `S3_REGION=auto`). The bucket needs CORS allowing `PUT` from your app origins. Without these, uploads return `503 STORAGE_NOT_CONFIGURED`. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for Stripe | Webhook URL: `https://<api>/api/v1/webhooks/payments/STRIPE`. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. |
| `TELEBIRR_*`, `CBE_BIRR_*` | — | Not active yet; see [payments.md](payments.md) |
| `NOTIFICATION_TRANSPORT` | ✅ | Only `log` exists today (development). **Production needs an email/SMS transport implementing `NotificationTransport`** (for example SES/Postmark for email and Africa's Talking or Twilio for SMS) before launch. |

Mobile: `EXPO_PUBLIC_API_URL` (see `apps/mobile/.env.example`).

## Running in production

1. Build the image: `docker build -f infrastructure/docker/api.Dockerfile -t estatex-api .`
2. Run migrations once per release, before starting new instances: `docker compose … run --rm migrate`, or `npx prisma migrate deploy` in the build stage.
3. Start the API containers behind Nginx or a load balancer, with Cloudflare in front for TLS and WAF. The webhook location must not modify request bodies (see `infrastructure/nginx/estatex.conf`).
4. Scaling beyond one instance:
   - Back the rate limiter with Redis (`@nestjs/throttler` storage). It is in-memory today.
   - Run the hourly subscription lifecycle job on exactly one instance. It is idempotent, so a duplicate run is harmless but wasteful.

## Mobile builds

Use EAS: `bunx eas-cli build` or `npx eas-cli@latest build --profile production`. Expo Go is enough for development: every native module in use is part of the Expo SDK. AR (Phase 8) will need a development build.

## Operations checklist (before launch)

- [ ] Real email + SMS transports configured
- [ ] S3/R2 bucket with CORS and a CDN (`S3_PUBLIC_BASE_URL`)
- [ ] Stripe live keys and webhook (UK/IE/UAE); Telebirr/CBE Birr validated in sandbox (ET)
- [ ] Final plan prices (the seed prices are placeholders)
- [ ] Postgres PITR backups plus a restore drill
- [ ] Error monitoring (Sentry) and uptime checks on `/api/v1/health`
- [ ] Redis-backed throttler if running more than one instance
- [ ] Security review of the CORS origins, the admin accounts, and `FINANCE_ADMIN` assignment
