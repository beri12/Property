/**
 * Seeds reference data (countries, currencies, plans) — safe in every
 * environment and idempotent.
 *
 * Demo marketplace data (an agency, an agent and sample listings) is created
 * ONLY when SEED_DEMO=true and never in production. Demo listings are clearly
 * fictional and must not be shown to real users.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { DEFAULT_PLAN_ENTITLEMENTS, type PlanCode } from '@estatex/shared';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const currencies = [
  { code: 'ETB', name: 'Ethiopian Birr', symbol: 'Br' },
  { code: 'GBP', name: 'Pound Sterling', symbol: '£' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ' },
  { code: 'USD', name: 'US Dollar', symbol: '$' },
];

const countries = [
  {
    code: 'ET',
    name: 'Ethiopia',
    defaultCurrency: 'ETB',
    locales: ['en', 'am'],
    timeZone: 'Africa/Addis_Ababa',
    paymentProviders: ['TELEBIRR', 'CBE_BIRR', 'MANUAL'] as const,
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    defaultCurrency: 'GBP',
    locales: ['en'],
    timeZone: 'Europe/London',
    paymentProviders: ['STRIPE', 'MANUAL'] as const,
  },
  {
    code: 'IE',
    name: 'Ireland',
    defaultCurrency: 'EUR',
    locales: ['en'],
    timeZone: 'Europe/Dublin',
    paymentProviders: ['STRIPE', 'MANUAL'] as const,
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    defaultCurrency: 'AED',
    locales: ['en', 'ar'],
    timeZone: 'Asia/Dubai',
    paymentProviders: ['STRIPE', 'MANUAL'] as const,
  },
];

/**
 * Placeholder price points — product/finance must confirm before launch.
 * Monthly price per currency; annual = 10× monthly (2 months free).
 */
const PLAN_PRICES: Record<Exclude<PlanCode, 'FREE'>, Record<string, number>> = {
  STARTER: { ETB: 1_500, GBP: 29, EUR: 35, AED: 129 },
  PROFESSIONAL: { ETB: 4_500, GBP: 79, EUR: 95, AED: 349 },
  BUSINESS: { ETB: 12_000, GBP: 199, EUR: 239, AED: 899 },
  ENTERPRISE: { ETB: 45_000, GBP: 749, EUR: 899, AED: 3_299 },
};

const plans: { code: PlanCode; name: string; description: string; trialDays: number; isPublic: boolean; sortOrder: number }[] = [
  {
    code: 'FREE',
    name: 'Free',
    description: 'For individual owners listing a property or two.',
    trialDays: 0,
    isPublic: true,
    sortOrder: 0,
  },
  {
    code: 'STARTER',
    name: 'Starter',
    description: 'Basic profile, limited listings and lead management.',
    trialDays: 14,
    isPublic: true,
    sortOrder: 1,
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional',
    description: 'Growing agencies: team members, advanced CRM and featured credits.',
    trialDays: 14,
    isPublic: true,
    sortOrder: 2,
  },
  {
    code: 'BUSINESS',
    name: 'Business',
    description: 'Larger portfolios, team management, advanced reports and automation.',
    trialDays: 14,
    isPublic: true,
    sortOrder: 3,
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise',
    description: 'Custom limits, branches, API access and dedicated support.',
    trialDays: 0,
    isPublic: true,
    sortOrder: 4,
  },
];

async function seedReference() {
  for (const c of currencies) await prisma.currency.upsert({ where: { code: c.code }, create: c, update: c });
  for (const c of countries) {
    const data = { ...c, paymentProviders: [...c.paymentProviders] };
    await prisma.country.upsert({ where: { code: c.code }, create: data, update: data });
  }
  for (const p of plans) {
    const entitlements = DEFAULT_PLAN_ENTITLEMENTS[p.code] as unknown as Prisma.InputJsonValue;
    const plan = await prisma.subscriptionPlan.upsert({
      where: { code: p.code },
      create: { ...p, entitlements },
      update: { ...p, entitlements },
    });
    if (p.code === 'FREE') continue;
    for (const [currency, monthly] of Object.entries(PLAN_PRICES[p.code])) {
      for (const [interval, amount] of [
        ['MONTHLY', monthly],
        ['ANNUAL', monthly * 10],
      ] as const) {
        await prisma.planPrice.upsert({
          where: { planId_currency_interval: { planId: plan.id, currency, interval } },
          create: { planId: plan.id, currency, interval, amount: new Prisma.Decimal(amount) },
          update: { amount: new Prisma.Decimal(amount) },
        });
      }
    }
  }
  console.log(`Seeded ${currencies.length} currencies, ${countries.length} countries, ${plans.length} plans.`);
}

const img = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=80`;

const demoListings = [
  {
    title: 'Grand Villa with Garden Terraces',
    type: 'VILLA',
    tx: 'SALE',
    price: 49_000_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Bole',
    beds: 5,
    baths: 4,
    area: 520,
    lat: 8.9958,
    lng: 38.7869,
    images: ['1613490493576-7fde63acd811', '1600607687939-ce8a6c25118c'],
    featured: true,
  },
  {
    title: 'Modern Three-Bedroom Apartment with Parking',
    type: 'APARTMENT',
    tx: 'SALE',
    price: 14_500_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Kazanchis',
    beds: 3,
    baths: 2,
    area: 165,
    lat: 9.0192,
    lng: 38.7636,
    images: ['1545324418-cc1a3fa10c00', '1502672260266-1c1ef2d93688'],
    featured: true,
  },
  {
    title: 'Luxury Villa near CMC',
    type: 'VILLA',
    tx: 'SALE',
    price: 38_000_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'CMC',
    beds: 4,
    baths: 4,
    area: 410,
    lat: 9.0213,
    lng: 38.846,
    images: ['1600596542815-ffad4c1539a9'],
    featured: true,
  },
  {
    title: 'Furnished Two-Bedroom for Rent in Old Airport',
    type: 'APARTMENT',
    tx: 'LONG_TERM_RENT',
    price: 85_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Old Airport',
    beds: 2,
    baths: 2,
    area: 120,
    lat: 8.989,
    lng: 38.73,
    images: ['1502672260266-1c1ef2d93688'],
    featured: false,
    furnished: true,
  },
  {
    title: 'Family House with Courtyard in Summit',
    type: 'HOUSE',
    tx: 'SALE',
    price: 22_000_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Summit',
    beds: 4,
    baths: 3,
    area: 300,
    lat: 9.005,
    lng: 38.86,
    images: ['1564013799919-ab600027ffc6'],
    featured: false,
  },
  {
    title: 'Commercial Office Floor in Bole Road',
    type: 'OFFICE',
    tx: 'LONG_TERM_RENT',
    price: 350_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Bole',
    beds: null,
    baths: 2,
    area: 600,
    lat: 9.0,
    lng: 38.785,
    images: ['1486406146926-c627a92ad1ab'],
    featured: false,
  },
  {
    title: 'Residential Plot in Legetafo',
    type: 'LAND',
    tx: 'SALE',
    price: 9_000_000,
    cur: 'ETB',
    country: 'ET',
    city: 'Addis Ababa',
    hood: 'Legetafo',
    beds: null,
    baths: null,
    area: null,
    land: 500,
    lat: 9.04,
    lng: 38.9,
    images: ['1500382017468-9049fed747ef'],
    featured: false,
  },
  {
    title: 'Palm-View Villa with Private Pool',
    type: 'VILLA',
    tx: 'SALE',
    price: 12_500_000,
    cur: 'AED',
    country: 'AE',
    city: 'Dubai',
    hood: 'Palm Jumeirah',
    beds: 5,
    baths: 6,
    area: 650,
    lat: 25.1124,
    lng: 55.139,
    images: ['1580587771525-78b9dba3b914', '1602343168117-bb8ffe3e2e9f'],
    featured: true,
  },
  {
    title: 'Off-Plan Two-Bedroom in Dubai Creek Harbour',
    type: 'APARTMENT',
    tx: 'OFF_PLAN',
    price: 2_100_000,
    cur: 'AED',
    country: 'AE',
    city: 'Dubai',
    hood: 'Dubai Creek Harbour',
    beds: 2,
    baths: 2,
    area: 110,
    lat: 25.2048,
    lng: 55.347,
    images: ['1545324418-cc1a3fa10c00'],
    featured: false,
  },
  {
    title: 'Georgian Townhouse in Notting Hill',
    type: 'HOUSE',
    tx: 'SALE',
    price: 3_250_000,
    cur: 'GBP',
    country: 'GB',
    city: 'London',
    hood: 'Notting Hill',
    beds: 4,
    baths: 3,
    area: 240,
    lat: 51.5094,
    lng: -0.196,
    images: ['1568605114967-8130f3a36994'],
    featured: true,
  },
  {
    title: 'Riverside Apartment in Canary Wharf',
    type: 'APARTMENT',
    tx: 'LONG_TERM_RENT',
    price: 3_400,
    cur: 'GBP',
    country: 'GB',
    city: 'London',
    hood: 'Canary Wharf',
    beds: 2,
    baths: 2,
    area: 85,
    lat: 51.5054,
    lng: -0.0235,
    images: ['1600585154340-be6161a56a0c'],
    featured: false,
  },
  {
    title: 'Contemporary Family Home in Dalkey',
    type: 'HOUSE',
    tx: 'SALE',
    price: 1_450_000,
    cur: 'EUR',
    country: 'IE',
    city: 'Dublin',
    hood: 'Dalkey',
    beds: 4,
    baths: 3,
    area: 210,
    lat: 53.278,
    lng: -6.1,
    images: ['1570129477492-45c003edd2be'],
    featured: true,
  },
] as const;

async function seedDemo() {
  const email = 'demo.agent@estatex.dev';
  const password = process.env.SEED_DEMO_PASSWORD ?? 'DemoAgent2026!';
  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      emailVerified: new Date(),
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      profile: { create: { firstName: 'Demo', lastName: 'Agent', countryCode: 'ET', preferredCurrency: 'ETB' } },
    },
    update: {},
  });
  let org = await prisma.organization.findUnique({ where: { slug: 'demo-realty' } });
  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: 'Demo Realty (sample data)',
        slug: 'demo-realty',
        type: 'AGENCY',
        countryCode: 'ET',
        email,
        description: 'Fictional agency used for development and demos.',
        members: { create: { userId: user.id, role: 'OWNER' } },
      },
    });
    // Demo org gets a long Business subscription so all demo listings can be published.
    const plan = await prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: 'BUSINESS' } });
    await prisma.subscription.create({
      data: {
        organizationId: org.id,
        planId: plan.id,
        status: 'ACTIVE',
        interval: 'ANNUAL',
        currency: 'ETB',
        amount: new Prisma.Decimal(0),
        provider: 'MANUAL',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 10 * 365 * 86_400_000),
      },
    });
  }

  const existing = await prisma.property.count({ where: { organizationId: org.id } });
  if (existing > 0) {
    console.log('Demo listings already present; skipping.');
    return;
  }
  const now = Date.now();
  for (const [i, l] of demoListings.entries()) {
    await prisma.property.create({
      data: {
        organizationId: org.id,
        agentId: user.id,
        slug: `demo-${i + 1}-${l.city.toLowerCase().replace(/\s+/g, '-')}`,
        title: l.title,
        description: `${l.title}. Sample listing for development and demos — not a real property. Located in ${l.hood}, ${l.city}, with quality finishes, natural light and convenient access to amenities.`,
        propertyType: l.type,
        transactionType: l.tx,
        price: new Prisma.Decimal(l.price),
        currency: l.cur,
        bedrooms: l.beds,
        bathrooms: l.baths,
        interiorAreaSqm: l.area,
        landAreaSqm: 'land' in l ? l.land : null,
        parkingSpaces: l.type === 'LAND' ? null : 2,
        furnishing: 'furnished' in l ? 'FURNISHED' : l.type === 'LAND' ? null : 'UNFURNISHED',
        amenities: l.type === 'LAND' ? ['Road access', 'Title deed'] : ['Parking', 'Security', 'Backup generator', 'Garden'],
        countryCode: l.country,
        city: l.city,
        neighborhood: l.hood,
        latitude: l.lat,
        longitude: l.lng,
        status: 'PUBLISHED',
        isFeatured: l.featured,
        publishedAt: new Date(now - i * 3_600_000),
        images: { create: l.images.map((id, sortOrder) => ({ url: img(id), alt: l.title, sortOrder })) },
      },
    });
  }
  console.log(`Seeded demo agency with ${demoListings.length} sample listings. Login: ${email}`);
}

async function main() {
  await seedReference();
  if (process.env.SEED_DEMO === 'true') {
    if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed demo data in production');
    await seedDemo();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
