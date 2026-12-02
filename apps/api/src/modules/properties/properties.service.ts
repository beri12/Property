import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreatePropertyInput, CursorPage, PropertyDetailDto, PropertySummaryDto, UpdatePropertyInput } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { StorageService, MAX_IMAGE_BYTES, type ImageContentType } from '../storage/storage.service';
import { uniqueSlug } from '../../common/utils/slug';
import { decodeCursor, toPage } from '../../common/utils/pagination';
import { detailInclude, summaryInclude, toDetail, toSummary } from './property.mapper';
import { Prisma, type ListingStatus } from '../../generated/prisma/client';
import type { OrgMembership } from '../../common/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGES_PER_LISTING = 40;
/** Roles that may only edit listings assigned to them. */
const OWN_LISTINGS_ONLY = new Set(['BROKER', 'SALES']);

type CreateParsed = Omit<CreatePropertyInput, 'price' | 'amenities'> & { price: string; amenities: string[] };

const notFound = () => new NotFoundException({ code: 'PROPERTY_NOT_FOUND', message: 'Property not found' });

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly storage: StorageService,
  ) {}

  /* ------------------------------ public ------------------------------ */

  async getPublic(idOrSlug: string, userId?: string): Promise<PropertyDetailDto> {
    const where: Prisma.PropertyWhereInput = {
      ...(UUID.test(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug }),
      status: 'PUBLISHED',
      deletedAt: null,
      organization: { deletedAt: null },
    };
    const p = await this.prisma.property.findFirst({ where, include: detailInclude });
    if (!p) throw notFound();
    // Fire-and-forget view counter (analytics events table arrives in Phase 11).
    void this.prisma.property.update({ where: { id: p.id }, data: { viewCount: { increment: 1 } } }).catch(() => undefined);
    const isFavorite = userId
      ? !!(await this.prisma.propertyFavorite.findUnique({ where: { userId_propertyId: { userId, propertyId: p.id } } }))
      : undefined;
    return toDetail(p, { isFavorite });
  }

  /* ----------------------------- favorites ---------------------------- */

  async addFavorite(userId: string, propertyId: string) {
    const exists = await this.prisma.property.findFirst({
      where: { id: propertyId, status: 'PUBLISHED', deletedAt: null },
      select: { id: true },
    });
    if (!exists) throw notFound();
    await this.prisma.propertyFavorite.upsert({
      where: { userId_propertyId: { userId, propertyId } },
      create: { userId, propertyId },
      update: {},
    });
    return { isFavorite: true as const };
  }

  async removeFavorite(userId: string, propertyId: string) {
    await this.prisma.propertyFavorite.deleteMany({ where: { userId, propertyId } });
  }

  async listFavorites(userId: string, cursor: string | undefined, limit: number): Promise<CursorPage<PropertySummaryDto>> {
    const c = decodeCursor<{ propertyId: string }>(cursor);
    const rows = await this.prisma.propertyFavorite.findMany({
      where: { userId, property: { status: 'PUBLISHED', deletedAt: null } },
      orderBy: [{ createdAt: 'desc' }, { propertyId: 'desc' }],
      take: limit + 1,
      ...(c ? { cursor: { userId_propertyId: { userId, propertyId: String(c.propertyId) } }, skip: 1 } : {}),
      include: { property: { include: summaryInclude } },
    });
    const page = toPage(rows, limit, (last) => ({ propertyId: last.propertyId }));
    const favs = new Set(page.items.map((r) => r.propertyId));
    return { items: page.items.map((r) => toSummary(r.property, { favorites: favs })), nextCursor: page.nextCursor };
  }

  /* --------------------------- organization --------------------------- */

  /** Loads a listing that belongs to the caller's organization, or 404. */
  private async ownedOrThrow(orgId: string, id: string) {
    if (!UUID.test(id)) throw notFound();
    const p = await this.prisma.property.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    if (!p) throw notFound();
    return p;
  }

  private assertCanEdit(m: OrgMembership, userId: string, agentId: string | null) {
    if (OWN_LISTINGS_ONLY.has(m.role) && agentId !== userId) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'You can only edit listings assigned to you' });
    }
  }

  async listForOrg(orgId: string, status: ListingStatus | undefined, cursor: string | undefined, limit: number) {
    const c = decodeCursor<{ id: string }>(cursor);
    const rows = await this.prisma.property.findMany({
      where: { organizationId: orgId, deletedAt: null, ...(status ? { status } : {}) },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(c ? { cursor: { id: String(c.id) }, skip: 1 } : {}),
      include: summaryInclude,
    });
    const page = toPage(rows, limit, (last) => ({ id: last.id }));
    return { items: page.items.map((r) => ({ ...toSummary(r, { revealExact: true }), status: r.status })), nextCursor: page.nextCursor };
  }

  async getForOrg(orgId: string, id: string): Promise<PropertyDetailDto> {
    await this.ownedOrThrow(orgId, id);
    const p = await this.prisma.property.findUniqueOrThrow({ where: { id }, include: detailInclude });
    return toDetail(p, { revealExact: true });
  }

  async create(m: OrgMembership, userId: string, input: CreateParsed): Promise<PropertyDetailDto> {
    const country = await this.prisma.country.findUnique({ where: { code: input.location.countryCode } });
    if (!country?.isActive) throw new BadRequestException({ code: 'COUNTRY_UNSUPPORTED', message: 'This country is not supported yet' });

    const { location, price, ...rest } = input;
    const p = await this.prisma.property.create({
      data: {
        ...rest,
        price: new Prisma.Decimal(price),
        organizationId: m.organizationId,
        agentId: userId,
        slug: uniqueSlug(`${input.title} ${location.city}`),
        countryCode: location.countryCode,
        city: location.city,
        neighborhood: location.neighborhood,
        addressLine: location.addressLine,
        hideExactAddress: location.hideExactAddress ?? true,
        latitude: location.latitude,
        longitude: location.longitude,
      },
      include: detailInclude,
    });
    await this.audit.record({
      actorId: userId,
      organizationId: m.organizationId,
      action: 'property.created',
      entityType: 'Property',
      entityId: p.id,
    });
    return toDetail(p, { revealExact: true });
  }

  async update(m: OrgMembership, userId: string, id: string, input: UpdatePropertyInput & { price?: string }): Promise<PropertyDetailDto> {
    const existing = await this.ownedOrThrow(m.organizationId, id);
    this.assertCanEdit(m, userId, existing.agentId);
    const { location, price, ...rest } = input;
    const p = await this.prisma.property.update({
      where: { id },
      data: {
        ...rest,
        ...(price !== undefined ? { price: new Prisma.Decimal(price) } : {}),
        ...(location
          ? {
              countryCode: location.countryCode,
              city: location.city,
              neighborhood: location.neighborhood ?? null,
              addressLine: location.addressLine ?? null,
              hideExactAddress: location.hideExactAddress ?? true,
              latitude: location.latitude ?? null,
              longitude: location.longitude ?? null,
            }
          : {}),
      },
      include: detailInclude,
    });
    await this.audit.record({
      actorId: userId,
      organizationId: m.organizationId,
      action: 'property.updated',
      entityType: 'Property',
      entityId: id,
      metadata: Object.keys(input),
    });
    return toDetail(p, { revealExact: true });
  }

  /** Publishing consumes an active-listing slot from the subscription. */
  async publish(m: OrgMembership, userId: string, id: string): Promise<PropertyDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.entitlements.lock(m.organizationId, tx);
      const p = await tx.property.findFirst({ where: { id, organizationId: m.organizationId, deletedAt: null } });
      if (!p) throw notFound();
      this.assertCanEdit(m, userId, p.agentId);
      if (p.status === 'PUBLISHED') return;
      if (p.status === 'REJECTED') {
        throw new BadRequestException({
          code: 'LISTING_REJECTED',
          message: 'This listing was rejected by moderation; edit it and contact support.',
        });
      }
      await this.entitlements.assertCapacity(m.organizationId, 'maxActiveListings', tx);
      await tx.property.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: p.publishedAt ?? new Date() } });
    });
    await this.audit.record({
      actorId: userId,
      organizationId: m.organizationId,
      action: 'property.published',
      entityType: 'Property',
      entityId: id,
    });
    return this.getForOrg(m.organizationId, id);
  }

  async archive(m: OrgMembership, userId: string, id: string): Promise<PropertyDetailDto> {
    const p = await this.ownedOrThrow(m.organizationId, id);
    this.assertCanEdit(m, userId, p.agentId);
    await this.prisma.property.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.audit.record({
      actorId: userId,
      organizationId: m.organizationId,
      action: 'property.archived',
      entityType: 'Property',
      entityId: id,
    });
    return this.getForOrg(m.organizationId, id);
  }

  async remove(m: OrgMembership, userId: string, id: string): Promise<void> {
    await this.ownedOrThrow(m.organizationId, id);
    await this.prisma.property.update({ where: { id }, data: { deletedAt: new Date(), status: 'ARCHIVED' } });
    await this.audit.record({
      actorId: userId,
      organizationId: m.organizationId,
      action: 'property.deleted',
      entityType: 'Property',
      entityId: id,
    });
  }

  /* ------------------------------ images ------------------------------ */

  async createImageUploadUrl(m: OrgMembership, userId: string, id: string, contentType: ImageContentType, sizeBytes: number) {
    const p = await this.ownedOrThrow(m.organizationId, id);
    this.assertCanEdit(m, userId, p.agentId);
    if (sizeBytes > MAX_IMAGE_BYTES) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: `Images must be at most ${MAX_IMAGE_BYTES / 1024 / 1024} MB` });
    }
    return this.storage.presignImageUpload(`orgs/${m.organizationId}/properties/${id}`, contentType, sizeBytes);
  }

  async attachImage(
    m: OrgMembership,
    userId: string,
    id: string,
    input: { storageKey: string; alt?: string; width?: number; height?: number },
  ) {
    const p = await this.ownedOrThrow(m.organizationId, id);
    this.assertCanEdit(m, userId, p.agentId);
    // The key must live under this listing's prefix — prevents attaching other tenants' files.
    const prefix = `orgs/${m.organizationId}/properties/${id}/`;
    if (!input.storageKey.startsWith(prefix) || input.storageKey.includes('..')) {
      throw new BadRequestException({ code: 'INVALID_STORAGE_KEY', message: 'Unknown upload' });
    }
    const head = await this.storage.head(input.storageKey);
    if (!head) throw new BadRequestException({ code: 'UPLOAD_NOT_FOUND', message: 'Upload not found; upload the file first' });
    if (!head.contentType?.startsWith('image/') || (head.size ?? 0) > MAX_IMAGE_BYTES) {
      throw new BadRequestException({ code: 'INVALID_FILE', message: 'Uploaded file is not an accepted image' });
    }
    const count = await this.prisma.propertyImage.count({ where: { propertyId: id } });
    if (count >= MAX_IMAGES_PER_LISTING) {
      throw new BadRequestException({ code: 'TOO_MANY_IMAGES', message: `A listing can have at most ${MAX_IMAGES_PER_LISTING} images` });
    }
    await this.prisma.propertyImage.create({
      data: {
        propertyId: id,
        storageKey: input.storageKey,
        url: this.storage.publicUrl(input.storageKey),
        alt: input.alt,
        width: input.width,
        height: input.height,
        sortOrder: count,
      },
    });
    return this.getForOrg(m.organizationId, id);
  }

  async removeImage(m: OrgMembership, userId: string, id: string, imageId: string) {
    const p = await this.ownedOrThrow(m.organizationId, id);
    this.assertCanEdit(m, userId, p.agentId);
    await this.prisma.propertyImage.deleteMany({ where: { id: imageId, propertyId: id } });
    return this.getForOrg(m.organizationId, id);
  }
}
