# Payments

## Provider status

| Provider | Markets | Checkout | Webhooks | Status |
| --- | --- | --- | --- | --- |
| Manual (bank transfer / cash) | All | Instructions + reference | Finance admin confirms via `POST /admin/payments/:id/confirm` | ✅ Working |
| Stripe Checkout | GB, IE, AE | Hosted Checkout Session | `Stripe-Signature` v1 HMAC, 5-min tolerance, verified; idempotent; reconciled | ✅ Working (needs keys) |
| Telebirr | ET | ⛔ returns 501 | RSA-SHA256 notification verification written | 🟡 Needs merchant onboarding + sandbox validation |
| CBE Birr | ET | ⛔ returns 501 | HMAC-SHA256 verification written | 🟡 Needs merchant onboarding + sandbox validation |

Providers are offered per country (`Country.paymentProviders`) **and** only when `adapter.isConfigured()` is true. The API never offers a payment method that cannot actually take money.

## Guarantees

- Only a verified webhook or a finance admin's confirmation marks a payment `SUCCEEDED`. A schedule or a pending checkout never counts as paid.
- The webhook is recorded once per `(provider, eventId)`. Duplicates return `200 { duplicate: true }`.
- The paid amount and currency must match the payment exactly. A mismatch returns `409`, leaves the payment pending, and stores the error on the webhook event for investigation.
- A webhook from provider A can't settle a payment created with provider B.
- Checkout accepts an `Idempotency-Key` header, so retries return the same payment.

## Telebirr / CBE Birr go-live checklist

1. Complete merchant onboarding and obtain the sandbox credentials (app id, app key, merchant code, RSA keys / API key).
2. Implement `createCheckout` in `apps/api/src/modules/payments/providers/ethiopian.adapters.ts` against the provider's current API: order creation, request signing, and the redirect or USSD push.
3. Confirm the notification field names and the signature canonicalisation against real sandbox callbacks. The current parser follows the documented pattern; **verify it before trusting it.**
4. Add recorded sandbox callbacks as test fixtures (see the Stripe tests in `test/subscriptions.e2e-spec.ts`).
5. Change `isConfigured()` to return true when the credentials are present.
