import { roleHasPermission, Permission, propertySearchSchema, createPropertySchema } from '@estatex/shared';
import { toPrefixTsQuery } from './property-search.service';

describe('toPrefixTsQuery', () => {
  it('builds AND-ed prefix terms', () => {
    expect(toPrefixTsQuery('modern villa')).toBe('modern:* & villa:*');
  });
  it('strips tsquery operators so input cannot alter the query', () => {
    expect(toPrefixTsQuery("a') | !b & c:*")).toBe('a:* & b:* & c:*');
    expect(toPrefixTsQuery('&&& |||')).toBeNull();
  });
  it('keeps non-Latin scripts (Amharic, Arabic)', () => {
    expect(toPrefixTsQuery('ቦሌ ቤት')).toBe('ቦሌ:* & ቤት:*');
    expect(toPrefixTsQuery('فيلا دبي')).toBe('فيلا:* & دبي:*');
  });
  it('caps the number of terms', () => {
    expect(toPrefixTsQuery('a b c d e f g h i j')!.split('&')).toHaveLength(8);
  });
});

describe('shared validation', () => {
  it('normalises money to 2-decimal strings and rejects bad amounts', () => {
    const base = {
      title: 'Nice home in town',
      description: 'A long enough description for validation.',
      propertyType: 'HOUSE',
      transactionType: 'SALE',
      currency: 'ETB',
      interiorAreaSqm: 100,
      location: { countryCode: 'ET', city: 'Addis Ababa' },
    };
    expect(createPropertySchema.parse({ ...base, price: 1500000 }).price).toBe('1500000.00');
    expect(createPropertySchema.safeParse({ ...base, price: '1.234' }).success).toBe(false);
    expect(createPropertySchema.safeParse({ ...base, price: -1 }).success).toBe(false);
  });
  it('requires an area except for land', () => {
    const base = {
      title: 'Plot of land here',
      description: 'A long enough description for validation.',
      transactionType: 'SALE',
      currency: 'ETB',
      price: 1,
      location: { countryCode: 'ET', city: 'Adama' },
    };
    expect(createPropertySchema.safeParse({ ...base, propertyType: 'LAND' }).success).toBe(true);
    expect(createPropertySchema.safeParse({ ...base, propertyType: 'HOUSE' }).success).toBe(false);
  });
  it('coerces query strings', () => {
    const q = propertySearchSchema.parse({ minBedrooms: '3', verifiedOnly: 'true', propertyType: 'VILLA', amenities: 'Parking, Pool' });
    expect(q).toMatchObject({
      minBedrooms: 3,
      verifiedOnly: true,
      propertyType: ['VILLA'],
      amenities: ['Parking', 'Pool'],
      sort: 'newest',
      limit: 20,
    });
  });
});

describe('role permissions', () => {
  it('matches the documented matrix', () => {
    expect(roleHasPermission('OWNER', Permission.ORG_DELETE)).toBe(true);
    expect(roleHasPermission('ADMIN', Permission.ORG_DELETE)).toBe(false);
    expect(roleHasPermission('BROKER', Permission.PROPERTIES_PUBLISH)).toBe(false);
    expect(roleHasPermission('SALES', Permission.PROPERTIES_CREATE)).toBe(false);
    expect(roleHasPermission('FINANCE', Permission.BILLING_MANAGE)).toBe(true);
    expect(roleHasPermission('BROKER', Permission.BILLING_READ)).toBe(false);
  });
});
