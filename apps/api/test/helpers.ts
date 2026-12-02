import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/bootstrap';
import { assertTestDatabase } from './global-setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { LogTransport, NOTIFICATION_TRANSPORT, type NotificationMessage } from '../src/modules/notifications/notifications.service';
import type { CreatePropertyInput } from '@estatex/shared';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
  outbox: NotificationMessage[];
}

export async function createTestContext(): Promise<TestContext> {
  const app = await createApp({ logger: false });
  await app.init();
  const prisma = app.get(PrismaService);
  const transport = app.get<LogTransport>(NOTIFICATION_TRANSPORT);
  return { app, prisma, http: () => request(app.getHttpServer()), outbox: transport.outbox };
}

/** Removes all tenant/user data but keeps reference data (countries, plans). */
export async function resetData(prisma: PrismaService): Promise<void> {
  assertTestDatabase(process.env.DATABASE_URL!);
  await prisma.$executeRawUnsafe(`
    TRUNCATE "PaymentWebhookEvent", "Payment", "Invoice", "Subscription", "Coupon",
      "PropertyInquiry", "PropertyFavorite", "PropertyImage", "Property",
      "OrganizationMember", "Organization", "AuditLog",
      "RefreshToken", "VerificationToken", "UserProfile", "User" CASCADE`);
}

export const API = '/api/v1';

export interface TestUser {
  id: string;
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string;
}

export async function registerUser(ctx: TestContext, overrides: Partial<{ email: string; phone: string }> = {}): Promise<TestUser> {
  const email = overrides.email ?? `user-${randomUUID().slice(0, 8)}@example.com`;
  const password = 'CorrectHorse42!';
  const res = await ctx
    .http()
    .post(`${API}/auth/register`)
    .send({ email, password, firstName: 'Test', lastName: 'User', ...(overrides.phone ? { phone: overrides.phone } : {}) })
    .expect(201);
  return {
    id: res.body.data.user.id,
    email,
    password,
    accessToken: res.body.data.tokens.accessToken,
    refreshToken: res.body.data.tokens.refreshToken,
  };
}

export async function createOrg(ctx: TestContext, user: TestUser, name = 'Acme Realty'): Promise<string> {
  const res = await ctx
    .http()
    .post(`${API}/organizations`)
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send({ name, type: 'AGENCY', countryCode: 'ET' })
    .expect(201);
  return res.body.data.id;
}

export function listingInput(overrides: Partial<CreatePropertyInput> = {}): CreatePropertyInput {
  return {
    title: 'Bright apartment near Bole',
    description: 'A bright, well-kept apartment close to shops, schools and transport links.',
    propertyType: 'APARTMENT',
    transactionType: 'SALE',
    price: '12000000',
    currency: 'ETB',
    bedrooms: 3,
    bathrooms: 2,
    interiorAreaSqm: 140,
    amenities: ['Parking'],
    location: {
      countryCode: 'ET',
      city: 'Addis Ababa',
      neighborhood: 'Bole',
      addressLine: 'House 12, Africa Ave',
      latitude: 8.99581,
      longitude: 38.78694,
    },
    ...overrides,
  };
}

export async function createListing(
  ctx: TestContext,
  user: TestUser,
  orgId: string,
  overrides: Partial<CreatePropertyInput> = {},
): Promise<string> {
  const res = await ctx
    .http()
    .post(`${API}/organizations/${orgId}/properties`)
    .set('Authorization', `Bearer ${user.accessToken}`)
    .send(listingInput(overrides))
    .expect(201);
  return res.body.data.id;
}

export function publish(ctx: TestContext, user: TestUser, orgId: string, id: string) {
  return ctx.http().post(`${API}/organizations/${orgId}/properties/${id}/publish`).set('Authorization', `Bearer ${user.accessToken}`);
}

export const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.accessToken}` });
