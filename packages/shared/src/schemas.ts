import { z } from 'zod';
import {
  CountryCode,
  CurrencyCode,
  FurnishingStatus,
  InquiryStatus,
  OrganizationType,
  OrgRole,
  PropertySort,
  PropertyType,
  TransactionType,
} from './enums';

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

/**
 * Monetary amounts travel as decimal strings ("15000000.00") so no precision is
 * lost in JSON. Numbers are accepted on input and normalised.
 */
export const moneySchema = z
  .union([z.number().nonnegative(), z.string().trim()])
  .transform((v) => (typeof v === 'number' ? v.toFixed(2) : v))
  .refine((v) => /^\d{1,15}(\.\d{1,2})?$/.test(v), {
    message: 'Must be a non-negative amount with at most 2 decimal places',
  });

const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

/** E.164 phone number, e.g. +251911234567 */
const phone = z.string().regex(/^\+[1-9]\d{6,14}$/, 'Use international format, e.g. +251911234567');

/** Query-string boolean: "true"/"1" → true. */
const queryBool = z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).transform((v) => v === true || v === 'true' || v === '1');

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export const registerSchema = z.object({
  email: z.email().toLowerCase(),
  password,
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: phone.optional(),
  locale: z.enum(['en', 'am', 'ar']).default('en'),
  countryCode: z.enum(CountryCode).default('ET'),
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.input<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(20) });
export type RefreshInput = z.infer<typeof refreshSchema>;

export const requestPasswordResetSchema = z.object({ email: z.email().toLowerCase() });
export const resetPasswordSchema = z.object({ token: z.string().min(20), password });
export const verifyEmailSchema = z.object({ token: z.string().min(20) });
export const requestOtpSchema = z.object({ phone });
export const verifyOtpSchema = z.object({ phone, code: z.string().regex(/^\d{6}$/) });

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: phone.optional(),
  locale: z.enum(['en', 'am', 'ar']).optional(),
  preferredCurrency: z.enum(CurrencyCode).optional(),
  bio: z.string().max(1000).optional(),
});
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;

/* ------------------------------------------------------------------ */
/* Organizations                                                       */
/* ------------------------------------------------------------------ */

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(OrganizationType),
  countryCode: z.enum(CountryCode),
  email: z.email().optional(),
  phone: phone.optional(),
  website: z.url().optional(),
  description: z.string().max(2000).optional(),
});
export type CreateOrganizationInput = z.input<typeof createOrganizationSchema>;

export const updateOrganizationSchema = createOrganizationSchema.partial().omit({ countryCode: true });
export type UpdateOrganizationInput = z.input<typeof updateOrganizationSchema>;

export const addMemberSchema = z.object({
  email: z.email().toLowerCase(),
  role: z.enum(OrgRole).refine((r) => r !== 'OWNER', 'Ownership is transferred, not assigned'),
});
export type AddMemberInput = z.input<typeof addMemberSchema>;

export const updateMemberSchema = z.object({
  role: z.enum(OrgRole).refine((r) => r !== 'OWNER', 'Ownership is transferred, not assigned'),
});

/* ------------------------------------------------------------------ */
/* Properties                                                          */
/* ------------------------------------------------------------------ */

export const propertyLocationSchema = z.object({
  countryCode: z.enum(CountryCode),
  city: z.string().trim().min(1).max(120),
  neighborhood: z.string().trim().max(120).optional(),
  addressLine: z.string().trim().max(300).optional(),
  /** When true, only city/neighbourhood and a fuzzed point are shown publicly. */
  hideExactAddress: z.boolean().default(true),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const createPropertySchema = z
  .object({
    title: z.string().trim().min(5).max(160),
    description: z.string().trim().min(20).max(10_000),
    propertyType: z.enum(PropertyType),
    transactionType: z.enum(TransactionType),
    price: moneySchema,
    currency: z.enum(CurrencyCode),
    bedrooms: z.number().int().min(0).max(100).optional(),
    bathrooms: z.number().int().min(0).max(100).optional(),
    floors: z.number().int().min(0).max(300).optional(),
    parkingSpaces: z.number().int().min(0).max(1000).optional(),
    interiorAreaSqm: z.number().positive().max(10_000_000).optional(),
    landAreaSqm: z.number().positive().max(100_000_000).optional(),
    yearBuilt: z.number().int().min(1800).max(2100).optional(),
    furnishing: z.enum(FurnishingStatus).optional(),
    condition: z.string().max(60).optional(),
    amenities: z.array(z.string().trim().min(1).max(60)).max(60).default([]),
    virtualTourUrl: z.url().optional(),
    location: propertyLocationSchema,
  })
  .refine((p) => p.propertyType === 'LAND' || p.interiorAreaSqm !== undefined || p.landAreaSqm !== undefined, {
    message: 'Provide an interior or land area',
    path: ['interiorAreaSqm'],
  });
export type CreatePropertyInput = z.input<typeof createPropertySchema>;

export const updatePropertySchema = z
  .object({
    title: z.string().trim().min(5).max(160),
    description: z.string().trim().min(20).max(10_000),
    propertyType: z.enum(PropertyType),
    transactionType: z.enum(TransactionType),
    price: moneySchema,
    currency: z.enum(CurrencyCode),
    bedrooms: z.number().int().min(0).max(100).nullable(),
    bathrooms: z.number().int().min(0).max(100).nullable(),
    floors: z.number().int().min(0).max(300).nullable(),
    parkingSpaces: z.number().int().min(0).max(1000).nullable(),
    interiorAreaSqm: z.number().positive().nullable(),
    landAreaSqm: z.number().positive().nullable(),
    yearBuilt: z.number().int().min(1800).max(2100).nullable(),
    furnishing: z.enum(FurnishingStatus).nullable(),
    condition: z.string().max(60).nullable(),
    amenities: z.array(z.string().trim().min(1).max(60)).max(60),
    virtualTourUrl: z.url().nullable(),
    location: propertyLocationSchema,
  })
  .partial();
export type UpdatePropertyInput = z.input<typeof updatePropertySchema>;

export const propertySearchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  countryCode: z.enum(CountryCode).optional(),
  city: z.string().trim().max(120).optional(),
  neighborhood: z.string().trim().max(120).optional(),
  propertyType: z
    .union([z.enum(PropertyType), z.array(z.enum(PropertyType))])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
  transactionType: z.enum(TransactionType).optional(),
  currency: z.enum(CurrencyCode).optional(),
  minPrice: moneySchema.optional(),
  maxPrice: moneySchema.optional(),
  minBedrooms: z.coerce.number().int().min(0).optional(),
  minBathrooms: z.coerce.number().int().min(0).optional(),
  minArea: z.coerce.number().min(0).optional(),
  maxArea: z.coerce.number().min(0).optional(),
  furnishing: z.enum(FurnishingStatus).optional(),
  amenities: z
    .union([z.string(), z.array(z.string())])
    .transform((v) =>
      Array.isArray(v)
        ? v
        : v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
    )
    .optional(),
  verifiedOnly: queryBool.optional(),
  featuredOnly: queryBool.optional(),
  /** Bounding box for map search: minLat,minLng,maxLat,maxLng */
  bbox: z
    .string()
    .transform((v) => v.split(',').map(Number))
    .refine((a) => a.length === 4 && a.every(Number.isFinite), 'bbox must be minLat,minLng,maxLat,maxLng')
    .optional(),
  sort: z.enum(PropertySort).default('newest'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type PropertySearchInput = z.input<typeof propertySearchSchema>;
export type PropertySearchQuery = z.output<typeof propertySearchSchema>;

/* ------------------------------------------------------------------ */
/* Inquiries                                                           */
/* ------------------------------------------------------------------ */

export const createInquirySchema = z.object({
  message: z.string().trim().min(5).max(2000),
  name: z.string().trim().min(1).max(120).optional(),
  email: z.email().optional(),
  phone: phone.optional(),
  preferredViewingAt: z.iso.datetime().optional(),
});
export type CreateInquiryInput = z.input<typeof createInquirySchema>;

export const updateInquirySchema = z.object({ status: z.enum(InquiryStatus) });

/* ------------------------------------------------------------------ */
/* Pagination                                                          */
/* ------------------------------------------------------------------ */

export const paginationSchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationInput = z.input<typeof paginationSchema>;

/* ------------------------------------------------------------------ */
/* Subscriptions                                                       */
/* ------------------------------------------------------------------ */

export const checkoutSchema = z.object({
  planCode: z.enum(['STARTER', 'PROFESSIONAL', 'BUSINESS', 'ENTERPRISE']),
  interval: z.enum(['MONTHLY', 'ANNUAL']),
  currency: z.enum(CurrencyCode),
  provider: z.enum(['STRIPE', 'TELEBIRR', 'CBE_BIRR', 'MANUAL']),
  couponCode: z.string().trim().max(40).optional(),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;
