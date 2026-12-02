import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { roleHasPermission, type OrgRole as SharedOrgRole, type Permission } from '@estatex/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { PERMISSIONS, PLATFORM_ROLES } from '../decorators/auth.decorators';
import type { AuthedRequest } from '../types';
import type { PlatformRole } from '../../generated/prisma/enums';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tenant isolation guard. For routes with @RequirePermissions it:
 *  1. reads the organization from the `:orgId` route param (never from the body),
 *  2. loads the caller's membership from the database,
 *  3. checks the role grants every required permission,
 *  4. exposes the membership as `req.membership` for services to scope queries.
 * Non-members get 404 (not 403) so organization IDs cannot be probed.
 */
@Injectable()
export class OrgPermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();

    const platformRoles = this.reflector.getAllAndOverride<PlatformRole[] | undefined>(PLATFORM_ROLES, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (platformRoles?.length) {
      if (!req.user || !platformRoles.includes(req.user.platformRole)) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Insufficient platform role' });
      }
    }

    const perms = this.reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!perms) return true;
    if (!req.user) throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Authentication required' });

    const orgId = req.params?.orgId;
    if (typeof orgId !== 'string' || !UUID.test(orgId)) {
      throw new NotFoundException({ code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found' });
    }

    const membership = await this.prisma.organizationMember.findFirst({
      where: { organizationId: orgId, userId: req.user.id, organization: { deletedAt: null } },
      select: { organizationId: true, role: true },
    });
    if (!membership) {
      throw new NotFoundException({ code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found' });
    }

    const missing = perms.filter((p) => !roleHasPermission(membership.role as SharedOrgRole, p));
    if (missing.length) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: `Your role (${membership.role}) does not allow this action`,
        details: { missing },
      });
    }

    req.membership = membership;
    return true;
  }
}
