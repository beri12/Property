import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AddMemberInput, CreateOrganizationInput, MemberDto, OrganizationDto, UpdateOrganizationInput } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EntitlementsService } from '../subscriptions/entitlements.service';
import { NotificationsService } from '../notifications/notifications.service';
import { uniqueSlug } from '../../common/utils/slug';
import type { OrgMembership } from '../../common/types';
import type { Organization, OrgRole } from '../../generated/prisma/client';

const MAX_OWNED_ORGS_PER_USER = 5;

export function toOrganizationDto(o: Organization): OrganizationDto {
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    type: o.type,
    countryCode: o.countryCode as OrganizationDto['countryCode'],
    email: o.email,
    phone: o.phone,
    website: o.website,
    description: o.description,
    logoUrl: o.logoUrl,
    verificationStatus: o.verificationStatus,
    createdAt: o.createdAt.toISOString(),
  };
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(userId: string, input: Required<Pick<CreateOrganizationInput, 'name' | 'type' | 'countryCode'>> & CreateOrganizationInput) {
    const owned = await this.prisma.organizationMember.count({ where: { userId, role: 'OWNER', organization: { deletedAt: null } } });
    if (owned >= MAX_OWNED_ORGS_PER_USER) {
      throw new BadRequestException({ code: 'ORG_LIMIT', message: `You can own at most ${MAX_OWNED_ORGS_PER_USER} organizations` });
    }
    const org = await this.prisma.organization.create({
      data: {
        name: input.name,
        type: input.type,
        countryCode: input.countryCode,
        email: input.email,
        phone: input.phone,
        website: input.website,
        description: input.description,
        slug: uniqueSlug(input.name),
        members: { create: { userId, role: 'OWNER' } },
      },
    });
    await this.audit.record({
      actorId: userId,
      organizationId: org.id,
      action: 'organization.created',
      entityType: 'Organization',
      entityId: org.id,
    });
    return toOrganizationDto(org);
  }

  async get(orgId: string) {
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, deletedAt: null } });
    if (!org) throw new NotFoundException({ code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found' });
    return toOrganizationDto(org);
  }

  async update(orgId: string, actorId: string, input: UpdateOrganizationInput) {
    const org = await this.prisma.organization.update({ where: { id: orgId }, data: input });
    await this.audit.record({
      actorId,
      organizationId: orgId,
      action: 'organization.updated',
      entityType: 'Organization',
      entityId: orgId,
      metadata: Object.keys(input),
    });
    return toOrganizationDto(org);
  }

  async softDelete(orgId: string, actorId: string) {
    await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: orgId }, data: { deletedAt: new Date() } }),
      this.prisma.property.updateMany({
        where: { organizationId: orgId, deletedAt: null },
        data: { status: 'ARCHIVED', deletedAt: new Date() },
      }),
    ]);
    await this.audit.record({
      actorId,
      organizationId: orgId,
      action: 'organization.deleted',
      entityType: 'Organization',
      entityId: orgId,
    });
  }

  async members(orgId: string): Promise<MemberDto[]> {
    const rows = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      firstName: m.user.profile?.firstName ?? '',
      lastName: m.user.profile?.lastName ?? '',
      role: m.role,
      joinedAt: m.createdAt.toISOString(),
    }));
  }

  private assertCanAssign(actor: OrgMembership, role: OrgRole) {
    if (role === 'ADMIN' && actor.role !== 'OWNER') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only the owner can assign administrators' });
    }
  }

  async addMember(actor: OrgMembership, actorId: string, input: Required<AddMemberInput>): Promise<MemberDto> {
    this.assertCanAssign(actor, input.role);
    const user = await this.prisma.user.findUnique({ where: { email: input.email }, include: { profile: true } });
    if (!user || user.deletedAt) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'No EstateX account uses this email. Ask them to sign up first.' });
    }

    const member = await this.prisma.$transaction(async (tx) => {
      await this.entitlements.lock(actor.organizationId, tx);
      const exists = await tx.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: actor.organizationId, userId: user.id } },
      });
      if (exists) throw new BadRequestException({ code: 'ALREADY_MEMBER', message: 'This user is already a member' });
      await this.entitlements.assertCapacity(actor.organizationId, 'maxTeamMembers', tx);
      return tx.organizationMember.create({ data: { organizationId: actor.organizationId, userId: user.id, role: input.role } });
    });

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: actor.organizationId } });
    await this.notifications.send({
      channel: 'email',
      to: user.email,
      template: 'organization_invite',
      data: { organization: org.name, role: input.role },
    });
    await this.audit.record({
      actorId,
      organizationId: actor.organizationId,
      action: 'member.added',
      entityType: 'User',
      entityId: user.id,
      metadata: { role: input.role },
    });
    return {
      userId: user.id,
      email: user.email,
      firstName: user.profile?.firstName ?? '',
      lastName: user.profile?.lastName ?? '',
      role: member.role,
      joinedAt: member.createdAt.toISOString(),
    };
  }

  async updateMemberRole(actor: OrgMembership, actorId: string, userId: string, role: OrgRole) {
    this.assertCanAssign(actor, role);
    const target = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: actor.organizationId, userId } },
    });
    if (!target) throw new NotFoundException({ code: 'MEMBER_NOT_FOUND', message: 'Member not found' });
    if (target.role === 'OWNER') throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: "The owner's role cannot be changed" });
    if (target.role === 'ADMIN' && actor.role !== 'OWNER') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only the owner can change an administrator' });
    }
    await this.prisma.organizationMember.update({
      where: { organizationId_userId: { organizationId: actor.organizationId, userId } },
      data: { role },
    });
    await this.audit.record({
      actorId,
      organizationId: actor.organizationId,
      action: 'member.role_changed',
      entityType: 'User',
      entityId: userId,
      metadata: { role },
    });
  }

  async removeMember(actor: OrgMembership, actorId: string, userId: string) {
    const target = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: actor.organizationId, userId } },
    });
    if (!target) throw new NotFoundException({ code: 'MEMBER_NOT_FOUND', message: 'Member not found' });
    if (target.role === 'OWNER') throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'The owner cannot be removed' });
    if (target.role === 'ADMIN' && actor.role !== 'OWNER') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Only the owner can remove an administrator' });
    }
    await this.prisma.organizationMember.delete({ where: { organizationId_userId: { organizationId: actor.organizationId, userId } } });
    await this.audit.record({
      actorId,
      organizationId: actor.organizationId,
      action: 'member.removed',
      entityType: 'User',
      entityId: userId,
    });
  }
}
