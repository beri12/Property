import type {
  CountryCode,
  CurrencyCode,
  FurnishingStatus,
  InquiryStatus,
  ListingStatus,
  OrganizationType,
  OrgRole,
  PlatformRole,
  PropertyType,
  SubscriptionStatus,
  TransactionType,
  VerificationStatus,
} from './enums';
import type { Entitlements } from './plans';

/** Every successful API response is wrapped as `{ data, meta? }`. */
export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

export interface UserDto {
  id: string;
  email: string;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  platformRole: PlatformRole;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  locale: string;
  preferredCurrency: CurrencyCode;
  countryCode: CountryCode;
  memberships: MembershipDto[];
}

export interface MembershipDto {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationType: OrganizationType;
  role: OrgRole;
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  type: OrganizationType;
  countryCode: CountryCode;
  email: string | null;
  phone: string | null;
  website: string | null;
  description: string | null;
  logoUrl: string | null;
  verificationStatus: VerificationStatus;
  createdAt: string;
}

export interface MemberDto {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: OrgRole;
  joinedAt: string;
}

export interface MoneyDto {
  /** Decimal string, e.g. "15000000.00" */
  amount: string;
  currency: CurrencyCode;
}

export interface PropertyImageDto {
  id: string;
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  sortOrder: number;
}

export interface PublicLocationDto {
  countryCode: CountryCode;
  city: string;
  neighborhood: string | null;
  /** Null when the owner hides the exact address. */
  addressLine: string | null;
  /** Rounded to ~1km when the exact address is hidden. */
  latitude: number | null;
  longitude: number | null;
  approximate: boolean;
}

export interface PropertySummaryDto {
  id: string;
  slug: string;
  title: string;
  propertyType: PropertyType;
  transactionType: TransactionType;
  price: MoneyDto;
  bedrooms: number | null;
  bathrooms: number | null;
  interiorAreaSqm: number | null;
  landAreaSqm: number | null;
  location: PublicLocationDto;
  coverImage: PropertyImageDto | null;
  isFeatured: boolean;
  verificationStatus: VerificationStatus;
  publishedAt: string | null;
  isFavorite?: boolean;
}

export interface PropertyDetailDto extends PropertySummaryDto {
  description: string;
  floors: number | null;
  parkingSpaces: number | null;
  yearBuilt: number | null;
  furnishing: FurnishingStatus | null;
  condition: string | null;
  amenities: string[];
  virtualTourUrl: string | null;
  images: PropertyImageDto[];
  status: ListingStatus;
  /** True only when a real GLB/glTF model has been uploaded. */
  has3dModel: boolean;
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    verificationStatus: VerificationStatus;
  };
  agent: {
    id: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    /** Only included when the agent opted into public contact details. */
    phone: string | null;
  } | null;
  viewCount: number;
}

export interface InquiryDto {
  id: string;
  propertyId: string;
  propertyTitle: string;
  message: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  preferredViewingAt: string | null;
  status: InquiryStatus;
  createdAt: string;
}

export interface SubscriptionPlanDto {
  code: string;
  name: string;
  description: string;
  entitlements: Entitlements;
  trialDays: number;
  prices: { currency: CurrencyCode; interval: 'MONTHLY' | 'ANNUAL'; amount: string }[];
}

export interface SubscriptionDto {
  id: string;
  planCode: string;
  planName: string;
  status: SubscriptionStatus;
  interval: 'MONTHLY' | 'ANNUAL';
  currency: CurrencyCode;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface UsageDto {
  entitlements: Entitlements;
  usage: {
    activeListings: number;
    teamMembers: number;
    leadsThisMonth: number;
  };
}

export interface CountryDto {
  code: CountryCode;
  name: string;
  defaultCurrency: CurrencyCode;
  locales: string[];
  timeZone: string;
}
