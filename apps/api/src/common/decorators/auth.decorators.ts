import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@estatex/shared';
import type { AuthedRequest, AuthUser, OrgMembership } from '../types';
import type { PlatformRole } from '../../generated/prisma/enums';

export const IS_PUBLIC = 'isPublic';
/** Route is reachable without a token. If a valid token is sent, `user` is still populated. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const PERMISSIONS = 'permissions';
/** Requires org membership (via :orgId) with all listed permissions. */
export const RequirePermissions = (...perms: Permission[]) => SetMetadata(PERMISSIONS, perms);

export const PLATFORM_ROLES = 'platformRoles';
export const RequirePlatformRole = (...roles: PlatformRole[]) => SetMetadata(PLATFORM_ROLES, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().user;
});

export const CurrentMembership = createParamDecorator((_: unknown, ctx: ExecutionContext): OrgMembership => {
  const m = ctx.switchToHttp().getRequest<AuthedRequest>().membership;
  if (!m) throw new Error('CurrentMembership used on a route without @RequirePermissions');
  return m;
});
