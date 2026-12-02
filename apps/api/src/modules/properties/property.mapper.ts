import type { PropertyDetailDto, PropertyImageDto, PropertySummaryDto, PublicLocationDto } from '@estatex/shared';
import type { Prisma } from '../../generated/prisma/client';

export const summaryInclude = {
  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
} satisfies Prisma.PropertyInclude;

export const detailInclude = {
  images: { orderBy: { sortOrder: 'asc' } },
  organization: { select: { id: true, name: true, slug: true, logoUrl: true, verificationStatus: true } },
  agent: {
    select: {
      id: true,
      phone: true,
      phoneVerified: true,
      profile: { select: { firstName: true, lastName: true, avatarUrl: true, showPhonePublicly: true } },
    },
  },
} satisfies Prisma.PropertyInclude;

type SummaryRow = Prisma.PropertyGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.PropertyGetPayload<{ include: typeof detailInclude }>;

/** ~1.1 km precision — enough for a map pin, not enough to find the door. */
const fuzz = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);

/**
 * Public location: when the owner hides the exact address, the street line is
 * dropped and coordinates are rounded. `revealExact` is for the owning org.
 */
export function toPublicLocation(p: SummaryRow | DetailRow, revealExact = false): PublicLocationDto {
  const hide = p.hideExactAddress && !revealExact;
  return {
    countryCode: p.countryCode as PublicLocationDto['countryCode'],
    city: p.city,
    neighborhood: p.neighborhood,
    addressLine: hide ? null : p.addressLine,
    latitude: hide ? fuzz(p.latitude) : p.latitude,
    longitude: hide ? fuzz(p.longitude) : p.longitude,
    approximate: hide,
  };
}

function toImage(i: SummaryRow['images'][number]): PropertyImageDto {
  return { id: i.id, url: i.url, alt: i.alt, width: i.width, height: i.height, sortOrder: i.sortOrder };
}

export function toSummary(p: SummaryRow, opts: { favorites?: Set<string>; revealExact?: boolean } = {}): PropertySummaryDto {
  const now = new Date();
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    propertyType: p.propertyType,
    transactionType: p.transactionType,
    price: { amount: p.price.toFixed(2), currency: p.currency as PropertySummaryDto['price']['currency'] },
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    interiorAreaSqm: p.interiorAreaSqm,
    landAreaSqm: p.landAreaSqm,
    location: toPublicLocation(p, opts.revealExact),
    coverImage: p.images[0] ? toImage(p.images[0]) : null,
    isFeatured: p.isFeatured && (!p.featuredUntil || p.featuredUntil > now),
    verificationStatus: p.verificationStatus,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    ...(opts.favorites ? { isFavorite: opts.favorites.has(p.id) } : {}),
  };
}

export function toDetail(p: DetailRow, opts: { isFavorite?: boolean; revealExact?: boolean } = {}): PropertyDetailDto {
  const summary = toSummary(p, { revealExact: opts.revealExact });
  const agentProfile = p.agent?.profile;
  return {
    ...summary,
    ...(opts.isFavorite !== undefined ? { isFavorite: opts.isFavorite } : {}),
    description: p.description,
    floors: p.floors,
    parkingSpaces: p.parkingSpaces,
    yearBuilt: p.yearBuilt,
    furnishing: p.furnishing,
    condition: p.condition,
    amenities: p.amenities,
    virtualTourUrl: p.virtualTourUrl,
    images: p.images.map(toImage),
    status: p.status,
    // No 3D asset pipeline yet (Phase 8): never claim a model exists.
    has3dModel: false,
    organization: p.organization,
    agent: p.agent
      ? {
          id: p.agent.id,
          firstName: agentProfile?.firstName ?? '',
          lastName: agentProfile?.lastName ?? '',
          avatarUrl: agentProfile?.avatarUrl ?? null,
          phone: agentProfile?.showPhonePublicly && p.agent.phoneVerified ? p.agent.phone : null,
        }
      : null,
    viewCount: p.viewCount,
  };
}
