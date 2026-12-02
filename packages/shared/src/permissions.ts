import { OrgRole } from './enums';

/**
 * Organization-scoped permissions. The API's PermissionsGuard is the source of
 * truth; clients use this map only to hide UI the user cannot use.
 */
export const Permission = {
  ORG_READ: 'org:read',
  ORG_UPDATE: 'org:update',
  ORG_DELETE: 'org:delete',
  MEMBERS_READ: 'members:read',
  MEMBERS_MANAGE: 'members:manage',
  PROPERTIES_READ: 'properties:read',
  PROPERTIES_CREATE: 'properties:create',
  PROPERTIES_UPDATE: 'properties:update',
  PROPERTIES_DELETE: 'properties:delete',
  PROPERTIES_PUBLISH: 'properties:publish',
  INQUIRIES_READ: 'inquiries:read',
  INQUIRIES_MANAGE: 'inquiries:manage',
  BILLING_READ: 'billing:read',
  BILLING_MANAGE: 'billing:manage',
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

const ALL = Object.values(Permission);
const P = Permission;

export const ROLE_PERMISSIONS: Record<OrgRole, readonly Permission[]> = {
  OWNER: ALL,
  ADMIN: ALL.filter((p) => p !== P.ORG_DELETE),
  AGENCY_MANAGER: [
    P.ORG_READ,
    P.MEMBERS_READ,
    P.MEMBERS_MANAGE,
    P.PROPERTIES_READ,
    P.PROPERTIES_CREATE,
    P.PROPERTIES_UPDATE,
    P.PROPERTIES_DELETE,
    P.PROPERTIES_PUBLISH,
    P.INQUIRIES_READ,
    P.INQUIRIES_MANAGE,
    P.BILLING_READ,
  ],
  BROKER: [P.ORG_READ, P.MEMBERS_READ, P.PROPERTIES_READ, P.PROPERTIES_CREATE, P.PROPERTIES_UPDATE, P.INQUIRIES_READ, P.INQUIRIES_MANAGE],
  PROPERTY_MANAGER: [
    P.ORG_READ,
    P.MEMBERS_READ,
    P.PROPERTIES_READ,
    P.PROPERTIES_CREATE,
    P.PROPERTIES_UPDATE,
    P.INQUIRIES_READ,
    P.INQUIRIES_MANAGE,
  ],
  DEVELOPER_MANAGER: [
    P.ORG_READ,
    P.MEMBERS_READ,
    P.PROPERTIES_READ,
    P.PROPERTIES_CREATE,
    P.PROPERTIES_UPDATE,
    P.PROPERTIES_PUBLISH,
    P.INQUIRIES_READ,
    P.INQUIRIES_MANAGE,
  ],
  FINANCE: [P.ORG_READ, P.MEMBERS_READ, P.PROPERTIES_READ, P.BILLING_READ, P.BILLING_MANAGE],
  SALES: [P.ORG_READ, P.PROPERTIES_READ, P.INQUIRIES_READ, P.INQUIRIES_MANAGE],
};

export function roleHasPermission(role: OrgRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
