import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateInquiryInput, CursorPage, InquiryDto } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { NotificationsService } from '../notifications/notifications.service';
import { decodeCursor, toPage } from '../../common/utils/pagination';
import type { InquiryStatus, Prisma } from '../../generated/prisma/client';

const inquiryInclude = { property: { select: { title: true } } } satisfies Prisma.PropertyInquiryInclude;
type InquiryRow = Prisma.PropertyInquiryGetPayload<{ include: typeof inquiryInclude }>;

function toDto(i: InquiryRow, opts: { hideContact?: boolean } = {}): InquiryDto {
  const hide = opts.hideContact && i.isLocked;
  return {
    id: i.id,
    propertyId: i.propertyId,
    propertyTitle: i.property.title,
    message: hide ? 'Upgrade your plan to view this lead.' : i.message,
    name: hide ? null : i.name,
    email: hide ? null : i.email,
    phone: hide ? null : i.phone,
    preferredViewingAt: i.preferredViewingAt?.toISOString() ?? null,
    status: i.status,
    createdAt: i.createdAt.toISOString(),
  };
}

@Injectable()
export class InquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(propertyId: string, input: CreateInquiryInput, userId?: string): Promise<InquiryDto> {
    const property = await this.prisma.property.findFirst({
      where: { id: propertyId, status: 'PUBLISHED', deletedAt: null },
      include: { agent: { select: { email: true } }, organization: { select: { email: true } } },
    });
    if (!property) throw new NotFoundException({ code: 'PROPERTY_NOT_FOUND', message: 'Property not found' });

    let contact = { name: input.name, email: input.email, phone: input.phone };
    if (userId) {
      const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } });
      contact = {
        name: input.name ?? (u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : undefined),
        email: input.email ?? u.email,
        phone: input.phone ?? u.phone ?? undefined,
      };
    } else if (!contact.name || (!contact.email && !contact.phone)) {
      throw new BadRequestException({ code: 'CONTACT_REQUIRED', message: 'Provide your name and an email or phone number' });
    }

    const inquiry = await this.prisma.$transaction(async (tx) => {
      await this.entitlements.lock(property.organizationId, tx);
      const { ok } = await this.entitlements.hasCapacity(property.organizationId, 'monthlyLeads', tx);
      return tx.propertyInquiry.create({
        data: {
          propertyId,
          organizationId: property.organizationId,
          userId,
          message: input.message,
          ...contact,
          preferredViewingAt: input.preferredViewingAt ? new Date(input.preferredViewingAt) : undefined,
          isLocked: !ok,
        },
        include: inquiryInclude,
      });
    });

    const notifyTo = property.agent?.email ?? property.organization.email;
    if (notifyTo) {
      await this.notifications.send({
        channel: 'email',
        to: notifyTo,
        template: 'inquiry_received',
        data: { propertyTitle: property.title, inquiryId: inquiry.id, locked: String(inquiry.isLocked) },
      });
    }
    // The sender always sees their own message in full.
    return toDto(inquiry);
  }

  async listForUser(userId: string, cursor: string | undefined, limit: number): Promise<CursorPage<InquiryDto>> {
    const c = decodeCursor<{ id: string }>(cursor);
    const rows = await this.prisma.propertyInquiry.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(c ? { cursor: { id: String(c.id) }, skip: 1 } : {}),
      include: inquiryInclude,
    });
    const page = toPage(rows, limit, (l) => ({ id: l.id }));
    return { items: page.items.map((i) => toDto(i)), nextCursor: page.nextCursor };
  }

  async listForOrg(orgId: string, cursor: string | undefined, limit: number): Promise<CursorPage<InquiryDto>> {
    const c = decodeCursor<{ id: string }>(cursor);
    const rows = await this.prisma.propertyInquiry.findMany({
      where: { organizationId: orgId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(c ? { cursor: { id: String(c.id) }, skip: 1 } : {}),
      include: inquiryInclude,
    });
    const page = toPage(rows, limit, (l) => ({ id: l.id }));
    return { items: page.items.map((i) => toDto(i, { hideContact: true })), nextCursor: page.nextCursor };
  }

  async updateStatus(orgId: string, id: string, status: InquiryStatus): Promise<InquiryDto> {
    const res = await this.prisma.propertyInquiry.updateMany({ where: { id, organizationId: orgId }, data: { status } });
    if (res.count === 0) throw new NotFoundException({ code: 'INQUIRY_NOT_FOUND', message: 'Inquiry not found' });
    const i = await this.prisma.propertyInquiry.findUniqueOrThrow({ where: { id }, include: inquiryInclude });
    return toDto(i, { hideContact: true });
  }

  /** After an upgrade, unlock this month's locked leads that now fit the quota. */
  async unlockWithinQuota(orgId: string): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await this.entitlements.lock(orgId, tx);
      const ent = await this.entitlements.getEntitlements(orgId, tx);
      const locked = await tx.propertyInquiry.findMany({
        where: { organizationId: orgId, isLocked: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!locked.length) return 0;
      let ids = locked.map((l) => l.id);
      if (ent.monthlyLeads !== null) {
        const monthStart = new Date();
        monthStart.setUTCDate(1);
        monthStart.setUTCHours(0, 0, 0, 0);
        const unlockedThisMonth = await tx.propertyInquiry.count({
          where: { organizationId: orgId, isLocked: false, createdAt: { gte: monthStart } },
        });
        ids = ids.slice(0, Math.max(0, ent.monthlyLeads - unlockedThisMonth));
      }
      if (!ids.length) return 0;
      const r = await tx.propertyInquiry.updateMany({ where: { id: { in: ids } }, data: { isLocked: false } });
      return r.count;
    });
  }
}
