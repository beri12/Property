# API reference

- Base URL: `/api/v1`
- Interactive docs (non-production): `/api/docs`, raw OpenAPI at `/api/docs-json`. They are generated from the same Zod schemas the API validates with.
- Auth: `Authorization: Bearer <accessToken>`. Every route requires it unless it is marked public in Swagger. Public routes still accept a token, for example to return `isFavorite`.
- Success: `{ "data": ... }`. Lists use `{ "data": { "items": [...], "nextCursor": "…" | null } }`; pass `cursor` back to get the next page.
- Error: `{ "error": { "statusCode": 402, "code": "PLAN_LIMIT_REACHED", "message": "…", "details": {…} } }`.

Common error codes:

| Code | Meaning |
| --- | --- |
| `VALIDATION_FAILED` | Body or query failed validation; `details` lists `{ path, message }`. |
| `UNAUTHENTICATED`, `INVALID_TOKEN` | No access token, or it is invalid or expired; refresh it. |
| `INVALID_REFRESH_TOKEN` | Session over. Sign in again. |
| `ORGANIZATION_NOT_FOUND` | Not a member of that organization (deliberately 404). |
| `PERMISSION_DENIED` | Member, but the role lacks the permission. |
| `PLAN_LIMIT_REACHED` (402) | Subscription quota reached; `details.entitlement` and `details.limit` say which. |
| `CURRENCY_REQUIRED` | Price filters need `currency`. |
| `PROVIDER_UNAVAILABLE` | That payment method isn't offered in the organization's country. |

## Examples

Register:

```bash
curl -X POST localhost:4000/api/v1/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"abebe@example.com","password":"CorrectHorse42!","firstName":"Abebe","lastName":"Kebede","countryCode":"ET"}'
```

Search for "modern 3-bedroom apartment in Addis Ababa under 15M ETB with parking":

```bash
curl 'localhost:4000/api/v1/properties?q=modern&propertyType=APARTMENT&city=Addis%20Ababa&minBedrooms=3&maxPrice=15000000&currency=ETB&amenities=Parking'
```

Map search (bounding box `minLat,minLng,maxLat,maxLng`), cheapest first:

```bash
curl 'localhost:4000/api/v1/properties?bbox=8.9,38.6,9.1,38.9&sort=price_asc&currency=ETB'
```

Create and publish a listing (publishing consumes a plan slot):

```bash
curl -X POST localhost:4000/api/v1/organizations/$ORG/properties -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Bright apartment near Bole","description":"Bright, well-kept apartment close to shops and transport.","propertyType":"APARTMENT","transactionType":"SALE","price":"12000000","currency":"ETB","bedrooms":3,"bathrooms":2,"interiorAreaSqm":140,"location":{"countryCode":"ET","city":"Addis Ababa","neighborhood":"Bole"}}'
```

```bash
curl -X POST localhost:4000/api/v1/organizations/$ORG/properties/$ID/publish -H "Authorization: Bearer $TOKEN"
```

Upload an image (presigned, direct to S3/R2):

```bash
curl -X POST localhost:4000/api/v1/organizations/$ORG/properties/$ID/images/upload-url -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"contentType":"image/jpeg","sizeBytes":834221}'
# → { uploadUrl, key, headers } ; PUT the file to uploadUrl with those headers, then:
```

```bash
curl -X POST localhost:4000/api/v1/organizations/$ORG/properties/$ID/images -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"storageKey":"<key>","alt":"Living room"}'
```

Subscribe with a bank transfer (stays pending until a finance admin confirms it):

```bash
curl -X POST localhost:4000/api/v1/organizations/$ORG/subscription/checkout -H "Authorization: Bearer $TOKEN" \
  -H 'Idempotency-Key: order-2026-001' -H 'Content-Type: application/json' \
  -d '{"planCode":"PROFESSIONAL","interval":"MONTHLY","currency":"ETB","provider":"MANUAL"}'
```

## Endpoints

Routes require a bearer token unless Swagger marks them public. Routes under `/organizations/{orgId}` also require membership plus the permission declared on the handler (matrix in `packages/shared/src/permissions.ts`).

### auth

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/v1/auth/email/resend` |  |
| POST | `/api/v1/auth/email/verify` |  |
| POST | `/api/v1/auth/login` |  |
| POST | `/api/v1/auth/logout` |  |
| POST | `/api/v1/auth/logout-all` |  |
| POST | `/api/v1/auth/otp/login/request` | Passwordless sign-in: send a code to a verified phone |
| POST | `/api/v1/auth/otp/login/verify` |  |
| POST | `/api/v1/auth/otp/request` | Send an SMS code to verify a phone number for the signed-in user |
| POST | `/api/v1/auth/otp/verify` |  |
| POST | `/api/v1/auth/password/forgot` |  |
| POST | `/api/v1/auth/password/reset` |  |
| POST | `/api/v1/auth/refresh` | Rotate a refresh token. Reusing an old token revokes the whole session family. |
| POST | `/api/v1/auth/register` | Create an account (sends an email verification link) |

### me

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/me` |  |
| PATCH | `/api/v1/me` |  |
| GET | `/api/v1/me/favorites` |  |
| GET | `/api/v1/me/inquiries` |  |

### marketplace

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/properties` | Search published listings (full-text, filters, map bbox, cursor pagination) |
| GET | `/api/v1/properties/featured` |  |
| GET | `/api/v1/properties/{idOrSlug}` |  |
| DELETE | `/api/v1/properties/{id}/favorite` |  |
| PUT | `/api/v1/properties/{id}/favorite` |  |
| POST | `/api/v1/properties/{id}/inquiries` | Contact the listing agent / request a viewing (guests must give name + email or phone) |
| GET | `/api/v1/properties/{id}/similar` |  |

### organizations

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/v1/organizations` |  |
| DELETE | `/api/v1/organizations/{orgId}` |  |
| GET | `/api/v1/organizations/{orgId}` |  |
| PATCH | `/api/v1/organizations/{orgId}` |  |
| GET | `/api/v1/organizations/{orgId}/members` |  |
| POST | `/api/v1/organizations/{orgId}/members` |  |
| DELETE | `/api/v1/organizations/{orgId}/members/{userId}` |  |
| PATCH | `/api/v1/organizations/{orgId}/members/{userId}` |  |

### workspace: listings

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/organizations/{orgId}/inquiries` |  |
| PATCH | `/api/v1/organizations/{orgId}/inquiries/{id}` |  |
| GET | `/api/v1/organizations/{orgId}/properties` |  |
| POST | `/api/v1/organizations/{orgId}/properties` | Create a draft listing (publishing consumes a plan slot) |
| DELETE | `/api/v1/organizations/{orgId}/properties/{id}` |  |
| GET | `/api/v1/organizations/{orgId}/properties/{id}` |  |
| PATCH | `/api/v1/organizations/{orgId}/properties/{id}` |  |
| POST | `/api/v1/organizations/{orgId}/properties/{id}/archive` |  |
| POST | `/api/v1/organizations/{orgId}/properties/{id}/images` | Attach an uploaded image (verified in storage before saving) |
| POST | `/api/v1/organizations/{orgId}/properties/{id}/images/upload-url` | Get a presigned PUT URL for a listing image (JPEG/PNG/WebP/AVIF, ≤15 MB) |
| DELETE | `/api/v1/organizations/{orgId}/properties/{id}/images/{imageId}` |  |
| POST | `/api/v1/organizations/{orgId}/properties/{id}/publish` |  |

### billing

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/plans` | Public subscription plans with prices per currency |

### workspace: billing

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/organizations/{orgId}/subscription` |  |
| POST | `/api/v1/organizations/{orgId}/subscription/cancel` |  |
| POST | `/api/v1/organizations/{orgId}/subscription/checkout` |  |
| GET | `/api/v1/organizations/{orgId}/subscription/invoices` |  |
| GET | `/api/v1/organizations/{orgId}/subscription/payments` |  |
| GET | `/api/v1/organizations/{orgId}/subscription/providers` | Payment methods available in the organization's country |
| POST | `/api/v1/organizations/{orgId}/subscription/trial` |  |
| GET | `/api/v1/organizations/{orgId}/subscription/usage` |  |

### webhooks

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/v1/webhooks/payments/{provider}` | Provider webhook endpoint (signature-verified, idempotent) |

### admin

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/v1/admin/payments/{id}/confirm` | Finance admin confirms a manual (bank transfer) payment was received |

### reference

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/countries` |  |
| GET | `/api/v1/health` |  |
