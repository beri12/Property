import {
  API,
  auth,
  createListing,
  createOrg,
  createTestContext,
  publish,
  registerUser,
  resetData,
  type TestContext,
  type TestUser,
} from './helpers';

describe('Marketplace search & listing detail (e2e)', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let orgId: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    ctx = await createTestContext();
    await resetData(ctx.prisma);
    owner = await registerUser(ctx);
    orgId = await createOrg(ctx, owner);
    await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/trial`)
      .set(auth(owner))
      .send({ planCode: 'PROFESSIONAL' })
      .expect(201);

    const rows = [
      {
        key: 'villa',
        title: 'Modern villa with pool in Bole',
        propertyType: 'VILLA',
        price: '45000000',
        bedrooms: 5,
        neighborhood: 'Bole',
      },
      {
        key: 'apt3',
        title: 'Modern three bedroom apartment',
        propertyType: 'APARTMENT',
        price: '14500000',
        bedrooms: 3,
        neighborhood: 'Kazanchis',
        amenities: ['Parking', 'Lift'],
      },
      {
        key: 'apt2',
        title: 'Cozy two bedroom apartment',
        propertyType: 'APARTMENT',
        price: '9000000',
        bedrooms: 2,
        neighborhood: 'Sarbet',
        amenities: ['Lift'],
      },
      {
        key: 'rent',
        title: 'Furnished apartment for rent',
        propertyType: 'APARTMENT',
        price: '60000',
        bedrooms: 2,
        neighborhood: 'Bole',
        transactionType: 'LONG_TERM_RENT',
      },
      {
        key: 'gbp',
        title: 'Modern London flat',
        propertyType: 'APARTMENT',
        price: '14000000',
        currency: 'GBP',
        bedrooms: 3,
        city: 'London',
        countryCode: 'GB',
        lat: 51.5,
        lng: -0.12,
      },
    ] as const;

    for (const r of rows) {
      const id = await createListing(ctx, owner, orgId, {
        title: r.title,
        propertyType: r.propertyType,
        price: r.price,
        currency: 'currency' in r ? r.currency : 'ETB',
        bedrooms: r.bedrooms,
        transactionType: 'transactionType' in r ? r.transactionType : 'SALE',
        amenities: 'amenities' in r ? [...r.amenities] : [],
        location: {
          countryCode: 'countryCode' in r ? r.countryCode : 'ET',
          city: 'city' in r ? r.city : 'Addis Ababa',
          neighborhood: 'neighborhood' in r ? r.neighborhood : undefined,
          latitude: 'lat' in r ? r.lat : 9.01,
          longitude: 'lng' in r ? r.lng : 38.76,
          addressLine: 'Secret street 1',
        },
      });
      await publish(ctx, owner, orgId, id).expect(200);
      ids[r.key] = id;
    }
    // A draft must never appear.
    ids.draft = await createListing(ctx, owner, orgId, { title: 'Modern draft villa never published' });
  });
  afterAll(() => ctx.app.close());

  const search = (q: string) =>
    ctx
      .http()
      .get(`${API}/properties?${q}`)
      .expect(200)
      .then((r) => r.body.data as { items: { id: string }[]; nextCursor: string | null });

  it('full-text search matches prefixes and ignores drafts', async () => {
    const r = await search('q=mod');
    expect(r.items.map((i) => i.id).sort()).toEqual([ids.villa, ids.apt3, ids.gbp].sort());
  });

  it('is safe against tsquery injection', async () => {
    const r = await search(`q=${encodeURIComponent("modern') | ('x & !:*")}`);
    expect(r.items.length).toBeGreaterThanOrEqual(0);
  });

  it('translates the brief example into structured filters', async () => {
    // "modern 3-bedroom apartment in Addis Ababa under 15 million ETB with parking"
    const r = await search(
      'q=modern&propertyType=APARTMENT&city=addis%20ababa&minBedrooms=3&maxPrice=15000000&currency=ETB&amenities=Parking',
    );
    expect(r.items.map((i) => i.id)).toEqual([ids.apt3]);
  });

  it('never compares prices across currencies', async () => {
    const r = await search('maxPrice=15000000&currency=ETB&propertyType=APARTMENT&transactionType=SALE');
    expect(r.items.map((i) => i.id).sort()).toEqual([ids.apt3, ids.apt2].sort());
    await ctx.http().get(`${API}/properties?maxPrice=100`).expect(400);
  });

  it('sorts by price and paginates with cursors without duplicates', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { items: { id: string; price: { amount: string } }[]; nextCursor: string | null } = await ctx
        .http()
        .get(`${API}/properties?currency=ETB&sort=price_asc&limit=2${cursor ? `&cursor=${cursor}` : ''}`)
        .expect(200)
        .then((r) => r.body.data);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual([ids.rent, ids.apt2, ids.apt3, ids.villa]);
  });

  it('supports map bounding-box search', async () => {
    const r = await search('bbox=51,-1,52,1');
    expect(r.items.map((i) => i.id)).toEqual([ids.gbp]);
    await ctx.http().get(`${API}/properties?bbox=1,2,3`).expect(400);
  });

  it('hides the exact address publicly but shows it to the owning organization', async () => {
    const pub = await ctx.http().get(`${API}/properties/${ids.apt3}`).expect(200);
    expect(pub.body.data.location).toMatchObject({ addressLine: null, latitude: 9.01, approximate: true });
    expect(pub.body.data.has3dModel).toBe(false);
    const own = await ctx.http().get(`${API}/organizations/${orgId}/properties/${ids.apt3}`).set(auth(owner)).expect(200);
    expect(own.body.data.location).toMatchObject({ addressLine: 'Secret street 1', approximate: false });
  });

  it('resolves listings by slug and counts views', async () => {
    const byId = await ctx.http().get(`${API}/properties/${ids.villa}`).expect(200);
    await ctx.http().get(`${API}/properties/${byId.body.data.slug}`).expect(200);
    await new Promise((r) => setTimeout(r, 100));
    const row = await ctx.prisma.property.findUniqueOrThrow({ where: { id: ids.villa } });
    expect(row.viewCount).toBeGreaterThanOrEqual(2);
  });

  it('favourites are per user and reflected in search results', async () => {
    const buyer = await registerUser(ctx);
    await ctx.http().put(`${API}/properties/${ids.apt2}/favorite`).set(auth(buyer)).expect(200);
    await ctx.http().put(`${API}/properties/${ids.apt2}/favorite`).set(auth(buyer)).expect(200); // idempotent
    await ctx.http().put(`${API}/properties/${ids.draft}/favorite`).set(auth(buyer)).expect(404);

    const favs = await ctx.http().get(`${API}/me/favorites`).set(auth(buyer)).expect(200);
    expect(favs.body.data.items.map((i: { id: string }) => i.id)).toEqual([ids.apt2]);

    const r = await ctx.http().get(`${API}/properties?q=cozy`).set(auth(buyer)).expect(200);
    expect(r.body.data.items[0].isFavorite).toBe(true);
    const anon = await ctx.http().get(`${API}/properties?q=cozy`).expect(200);
    expect(anon.body.data.items[0].isFavorite).toBeUndefined();

    await ctx.http().delete(`${API}/properties/${ids.apt2}/favorite`).set(auth(buyer)).expect(204);
    const after = await ctx.http().get(`${API}/me/favorites`).set(auth(buyer)).expect(200);
    expect(after.body.data.items).toHaveLength(0);
  });

  it('returns similar listings in the same currency and city only', async () => {
    const r = await ctx.http().get(`${API}/properties/${ids.apt3}/similar`).expect(200);
    const similar = r.body.data.map((i: { id: string }) => i.id);
    expect(similar).not.toContain(ids.gbp);
    expect(similar).not.toContain(ids.apt3);
  });
});
