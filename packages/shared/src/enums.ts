/**
 * Domain enums shared by the API (mirrored in the Prisma schema) and clients.
 * Keep the string values in sync with `apps/api/prisma/schema.prisma`.
 */

export const PlatformRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PLATFORM_SUPPORT: 'PLATFORM_SUPPORT',
  FINANCE_ADMIN: 'FINANCE_ADMIN',
  CONTENT_MODERATOR: 'CONTENT_MODERATOR',
  USER: 'USER',
} as const;
export type PlatformRole = (typeof PlatformRole)[keyof typeof PlatformRole];

export const OrgRole = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  AGENCY_MANAGER: 'AGENCY_MANAGER',
  BROKER: 'BROKER',
  PROPERTY_MANAGER: 'PROPERTY_MANAGER',
  DEVELOPER_MANAGER: 'DEVELOPER_MANAGER',
  FINANCE: 'FINANCE',
  SALES: 'SALES',
} as const;
export type OrgRole = (typeof OrgRole)[keyof typeof OrgRole];

export const OrganizationType = {
  AGENCY: 'AGENCY',
  DEVELOPER: 'DEVELOPER',
  PROPERTY_MANAGER: 'PROPERTY_MANAGER',
  INDIVIDUAL_OWNER: 'INDIVIDUAL_OWNER',
  ENTERPRISE: 'ENTERPRISE',
} as const;
export type OrganizationType = (typeof OrganizationType)[keyof typeof OrganizationType];

export const PropertyType = {
  HOUSE: 'HOUSE',
  APARTMENT: 'APARTMENT',
  VILLA: 'VILLA',
  CONDOMINIUM: 'CONDOMINIUM',
  LAND: 'LAND',
  COMMERCIAL_BUILDING: 'COMMERCIAL_BUILDING',
  OFFICE: 'OFFICE',
  RETAIL: 'RETAIL',
  WAREHOUSE: 'WAREHOUSE',
} as const;
export type PropertyType = (typeof PropertyType)[keyof typeof PropertyType];

export const TransactionType = {
  SALE: 'SALE',
  LONG_TERM_RENT: 'LONG_TERM_RENT',
  SHORT_TERM_RENT: 'SHORT_TERM_RENT',
  OFF_PLAN: 'OFF_PLAN',
} as const;
export type TransactionType = (typeof TransactionType)[keyof typeof TransactionType];

export const ListingStatus = {
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
  REJECTED: 'REJECTED',
} as const;
export type ListingStatus = (typeof ListingStatus)[keyof typeof ListingStatus];

export const VerificationStatus = {
  UNVERIFIED: 'UNVERIFIED',
  PENDING: 'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

export const FurnishingStatus = {
  FURNISHED: 'FURNISHED',
  SEMI_FURNISHED: 'SEMI_FURNISHED',
  UNFURNISHED: 'UNFURNISHED',
} as const;
export type FurnishingStatus = (typeof FurnishingStatus)[keyof typeof FurnishingStatus];

export const InquiryStatus = {
  NEW: 'NEW',
  RESPONDED: 'RESPONDED',
  CLOSED: 'CLOSED',
} as const;
export type InquiryStatus = (typeof InquiryStatus)[keyof typeof InquiryStatus];

export const SubscriptionStatus = {
  TRIALING: 'TRIALING',
  ACTIVE: 'ACTIVE',
  PAST_DUE: 'PAST_DUE',
  GRACE_PERIOD: 'GRACE_PERIOD',
  CANCELED: 'CANCELED',
  EXPIRED: 'EXPIRED',
} as const;
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

export const BillingInterval = {
  MONTHLY: 'MONTHLY',
  ANNUAL: 'ANNUAL',
} as const;
export type BillingInterval = (typeof BillingInterval)[keyof typeof BillingInterval];

export const PaymentStatus = {
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const PaymentProviderCode = {
  STRIPE: 'STRIPE',
  TELEBIRR: 'TELEBIRR',
  CBE_BIRR: 'CBE_BIRR',
  /** Bank transfer / cash confirmed manually by a finance admin. */
  MANUAL: 'MANUAL',
} as const;
export type PaymentProviderCode = (typeof PaymentProviderCode)[keyof typeof PaymentProviderCode];

export const CurrencyCode = {
  ETB: 'ETB',
  GBP: 'GBP',
  EUR: 'EUR',
  AED: 'AED',
  USD: 'USD',
} as const;
export type CurrencyCode = (typeof CurrencyCode)[keyof typeof CurrencyCode];

export const CountryCode = {
  ET: 'ET',
  GB: 'GB',
  IE: 'IE',
  AE: 'AE',
} as const;
export type CountryCode = (typeof CountryCode)[keyof typeof CountryCode];

export const PropertySort = {
  NEWEST: 'newest',
  PRICE_ASC: 'price_asc',
  PRICE_DESC: 'price_desc',
  RELEVANCE: 'relevance',
} as const;
export type PropertySort = (typeof PropertySort)[keyof typeof PropertySort];
