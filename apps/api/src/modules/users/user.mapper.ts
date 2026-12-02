import type { UserDto } from '@estatex/shared';
import type { Prisma } from '../../generated/prisma/client';

export const userWithRelations = {
  profile: true,
  memberships: {
    where: { organization: { deletedAt: null } },
    include: { organization: { select: { id: true, name: true, slug: true, type: true } } },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.UserInclude;

export type UserWithRelations = Prisma.UserGetPayload<{ include: typeof userWithRelations }>;

export function toUserDto(u: UserWithRelations): UserDto {
  return {
    id: u.id,
    email: u.email,
    emailVerified: !!u.emailVerified,
    phone: u.phone,
    phoneVerified: !!u.phoneVerified,
    platformRole: u.platformRole,
    firstName: u.profile?.firstName ?? '',
    lastName: u.profile?.lastName ?? '',
    avatarUrl: u.profile?.avatarUrl ?? null,
    locale: u.profile?.locale ?? 'en',
    preferredCurrency: (u.profile?.preferredCurrency ?? 'ETB') as UserDto['preferredCurrency'],
    countryCode: (u.profile?.countryCode ?? 'ET') as UserDto['countryCode'],
    memberships: u.memberships.map((m) => ({
      organizationId: m.organization.id,
      organizationName: m.organization.name,
      organizationSlug: m.organization.slug,
      organizationType: m.organization.type,
      role: m.role,
    })),
  };
}
