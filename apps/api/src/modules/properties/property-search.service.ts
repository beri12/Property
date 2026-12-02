import { BadRequestException, Injectable } from '@nestjs/common';
import type { CursorPage, PropertySearchQuery, PropertySummaryDto } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { decodeCursor, encodeCursor, toPage } from '../../common/utils/pagination';
import { summaryInclude, toSummary } from './property.mapper';
import { Prisma } from '../../generated/prisma/client';

/** Upper bound of full-text candidates considered for one query. */
const FTS_CANDIDATES = 1000;

/**
 * Builds a prefix-matching tsquery ("modern villa" → "modern:* & villa:*").
 * Only Unicode letters/digits survive, so user input can't inject tsquery syntax.
 */
export function toPrefixTsQuery(q: string): string | null {
  const terms = q
    .normalize('NFKC')
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
    .slice(0, 8);
  return terms.length ? terms.map((t) => `${t}:*`).join(' & ') : null;
}

@Injectable()
export class PropertySearchService {
  constructor(private readonly prisma: PrismaService) {}

  private buildWhere(q: PropertySearchQuery): Prisma.PropertyWhereInput {
    if ((q.minPrice || q.maxPrice) && !q.currency) {
      throw new BadRequestException({
        code: 'CURRENCY_REQUIRED',
        message: 'A currency is required when filtering by price (prices in different currencies are never compared).',
      });
    }
    const now = new Date();
    const where: Prisma.PropertyWhereInput = {
      status: 'PUBLISHED',
      deletedAt: null,
      organization: { deletedAt: null },
    };
    if (q.countryCode) where.countryCode = q.countryCode;
    if (q.city) where.city = { equals: q.city, mode: 'insensitive' };
    if (q.neighborhood) where.neighborhood = { equals: q.neighborhood, mode: 'insensitive' };
    if (q.propertyType?.length) where.propertyType = { in: q.propertyType };
    if (q.transactionType) where.transactionType = q.transactionType;
    if (q.currency) where.currency = q.currency;
    if (q.minPrice || q.maxPrice) {
      where.price = {
        ...(q.minPrice ? { gte: new Prisma.Decimal(q.minPrice) } : {}),
        ...(q.maxPrice ? { lte: new Prisma.Decimal(q.maxPrice) } : {}),
      };
    }
    if (q.minBedrooms !== undefined) where.bedrooms = { gte: q.minBedrooms };
    if (q.minBathrooms !== undefined) where.bathrooms = { gte: q.minBathrooms };
    if (q.minArea !== undefined || q.maxArea !== undefined) {
      where.interiorAreaSqm = {
        ...(q.minArea !== undefined ? { gte: q.minArea } : {}),
        ...(q.maxArea !== undefined ? { lte: q.maxArea } : {}),
      };
    }
    if (q.furnishing) where.furnishing = q.furnishing;
    if (q.amenities?.length) where.amenities = { hasEvery: q.amenities };
    if (q.verifiedOnly) where.verificationStatus = 'VERIFIED';
    if (q.featuredOnly) {
      where.isFeatured = true;
      where.OR = [{ featuredUntil: null }, { featuredUntil: { gt: now } }];
    }
    if (q.bbox) {
      const [minLat, minLng, maxLat, maxLng] = q.bbox as unknown as number[];
      where.latitude = { gte: minLat, lte: maxLat };
      where.longitude = { gte: minLng, lte: maxLng };
    }
    return where;
  }

  /** Returns ranked IDs matching the text query (best first). */
  private async fullTextIds(text: string): Promise<{ id: string; rank: number }[]> {
    const tsq = toPrefixTsQuery(text);
    if (!tsq) return [];
    return this.prisma.$queryRaw<{ id: string; rank: number }[]>`
      SELECT id::text AS id, ts_rank("searchVector", to_tsquery('simple', ${tsq}))::float8 AS rank
      FROM "Property"
      WHERE "status" = 'PUBLISHED' AND "deletedAt" IS NULL
        AND "searchVector" @@ to_tsquery('simple', ${tsq})
      ORDER BY rank DESC
      LIMIT ${FTS_CANDIDATES}`;
  }

  private async favoritesFor(userId: string | undefined, ids: string[]): Promise<Set<string> | undefined> {
    if (!userId) return undefined;
    const favs = await this.prisma.propertyFavorite.findMany({
      where: { userId, propertyId: { in: ids } },
      select: { propertyId: true },
    });
    return new Set(favs.map((f) => f.propertyId));
  }

  async search(q: PropertySearchQuery, userId?: string): Promise<CursorPage<PropertySummaryDto>> {
    const where = this.buildWhere(q);
    const limit = q.limit;

    let ranked: { id: string; rank: number }[] | undefined;
    if (q.q) {
      ranked = await this.fullTextIds(q.q);
      if (!ranked.length) return { items: [], nextCursor: null };
      where.id = { in: ranked.map((r) => r.id) };
    }

    // Relevance ordering: rank in memory over the (bounded) candidate set, offset cursor.
    if (q.sort === 'relevance' && ranked) {
      const matching = await this.prisma.property.findMany({ where, select: { id: true } });
      const allowed = new Set(matching.map((m) => m.id));
      const orderedIds = ranked.filter((r) => allowed.has(r.id)).map((r) => r.id);
      const offset = Number(decodeCursor<{ o: number }>(q.cursor)?.o ?? 0);
      const pageIds = orderedIds.slice(offset, offset + limit);
      const rows = await this.prisma.property.findMany({ where: { id: { in: pageIds } }, include: summaryInclude });
      const byId = new Map(rows.map((r) => [r.id, r]));
      const favorites = await this.favoritesFor(userId, pageIds);
      return {
        items: pageIds.flatMap((id) => {
          const row = byId.get(id);
          return row ? [toSummary(row, { favorites })] : [];
        }),
        nextCursor: offset + limit < orderedIds.length ? encodeCursor({ o: offset + limit }) : null,
      };
    }

    const orderBy: Prisma.PropertyOrderByWithRelationInput[] =
      q.sort === 'price_asc'
        ? [{ price: 'asc' }, { id: 'asc' }]
        : q.sort === 'price_desc'
          ? [{ price: 'desc' }, { id: 'desc' }]
          : [{ publishedAt: 'desc' }, { id: 'desc' }];

    const cursor = decodeCursor<{ id: string }>(q.cursor);
    const rows = await this.prisma.property.findMany({
      where,
      orderBy,
      take: limit + 1,
      ...(cursor ? { cursor: { id: String(cursor.id) }, skip: 1 } : {}),
      include: summaryInclude,
    });
    const page = toPage(rows, limit, (last) => ({ id: last.id }));
    const favorites = await this.favoritesFor(
      userId,
      page.items.map((r) => r.id),
    );
    return { items: page.items.map((r) => toSummary(r, { favorites })), nextCursor: page.nextCursor };
  }

  async featured(countryCode: string | undefined, limit: number, userId?: string): Promise<PropertySummaryDto[]> {
    const now = new Date();
    const rows = await this.prisma.property.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        isFeatured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
        ...(countryCode ? { countryCode } : {}),
      },
      orderBy: [{ publishedAt: 'desc' }],
      take: limit,
      include: summaryInclude,
    });
    const favorites = await this.favoritesFor(
      userId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => toSummary(r, { favorites }));
  }

  /** Same type & transaction, same city, closest in price (same currency only). */
  async similar(propertyId: string, userId?: string): Promise<PropertySummaryDto[]> {
    const base = await this.prisma.property.findFirst({ where: { id: propertyId, status: 'PUBLISHED', deletedAt: null } });
    if (!base) return [];
    const rows = await this.prisma.property.findMany({
      where: {
        id: { not: base.id },
        status: 'PUBLISHED',
        deletedAt: null,
        propertyType: base.propertyType,
        transactionType: base.transactionType,
        countryCode: base.countryCode,
        city: base.city,
        currency: base.currency,
        price: { gte: base.price.mul(0.6), lte: base.price.mul(1.4) },
      },
      take: 8,
      orderBy: { publishedAt: 'desc' },
      include: summaryInclude,
    });
    const favorites = await this.favoritesFor(
      userId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => toSummary(r, { favorites }));
  }
}
