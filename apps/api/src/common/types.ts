import type { Request } from 'express';
import type { OrgRole, PlatformRole } from '../generated/prisma/enums';

export interface AuthUser {
  id: string;
  platformRole: PlatformRole;
}

export interface OrgMembership {
  organizationId: string;
  role: OrgRole;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  membership?: OrgMembership;
  rawBody?: Buffer;
}

export interface JwtPayload {
  sub: string;
  role: PlatformRole;
}
