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

/**
 * Multi-tenant isolation: a member of organization A must never read or
 * modify organization B's data, whatever IDs they put in the URL.
 */
describe('Tenant isolation & RBAC (e2e)', () => {
  let ctx: TestContext;
  let alice: TestUser;
  let bob: TestUser;
  let orgA: string;
  let orgB: string;
  let listingA: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetData(ctx.prisma);
    alice = await registerUser(ctx);
    bob = await registerUser(ctx);
    orgA = await createOrg(ctx, alice, 'Alice Homes');
    orgB = await createOrg(ctx, bob, 'Bob Estates');
    listingA = await createListing(ctx, alice, orgA);
  });

  it("returns 404 (not 403) for another tenant's organization", async () => {
    const r = await ctx.http().get(`${API}/organizations/${orgA}`).set(auth(bob)).expect(404);
    expect(r.body.error.code).toBe('ORGANIZATION_NOT_FOUND');
    await ctx.http().get(`${API}/organizations/${orgA}/members`).set(auth(bob)).expect(404);
    await ctx.http().get(`${API}/organizations/${orgA}/properties`).set(auth(bob)).expect(404);
    await ctx.http().get(`${API}/organizations/${orgA}/inquiries`).set(auth(bob)).expect(404);
    await ctx.http().get(`${API}/organizations/${orgA}/subscription`).set(auth(bob)).expect(404);
  });

  it("cannot reach another tenant's listing through one's own organization path", async () => {
    await ctx.http().get(`${API}/organizations/${orgB}/properties/${listingA}`).set(auth(bob)).expect(404);
    await ctx
      .http()
      .patch(`${API}/organizations/${orgB}/properties/${listingA}`)
      .set(auth(bob))
      .send({ title: 'Hijacked listing title' })
      .expect(404);
    await ctx.http().post(`${API}/organizations/${orgB}/properties/${listingA}/publish`).set(auth(bob)).expect(404);
    await ctx.http().delete(`${API}/organizations/${orgB}/properties/${listingA}`).set(auth(bob)).expect(404);

    const row = await ctx.prisma.property.findUniqueOrThrow({ where: { id: listingA } });
    expect(row.title).toBe('Bright apartment near Bole');
    expect(row.deletedAt).toBeNull();
  });

  it("lists only the caller's own organization's listings", async () => {
    await createListing(ctx, bob, orgB, { title: 'Bob listing in Bole area' });
    const r = await ctx.http().get(`${API}/organizations/${orgB}/properties`).set(auth(bob)).expect(200);
    expect(r.body.data.items).toHaveLength(1);
    expect(r.body.data.items[0].title).toBe('Bob listing in Bole area');
  });

  it('hides draft listings from the public marketplace', async () => {
    await ctx.http().get(`${API}/properties/${listingA}`).expect(404);
    await publish(ctx, alice, orgA, listingA).expect(200);
    await ctx.http().get(`${API}/properties/${listingA}`).expect(200);
  });

  it('enforces role permissions inside an organization', async () => {
    await ctx.http().post(`${API}/organizations/${orgA}/subscription/trial`).set(auth(alice)).send({ planCode: 'STARTER' }).expect(201);
    const sales = await registerUser(ctx);
    await ctx.http().post(`${API}/organizations/${orgA}/members`).set(auth(alice)).send({ email: sales.email, role: 'SALES' }).expect(201);

    // SALES can read listings but not create, publish or manage members.
    await ctx.http().get(`${API}/organizations/${orgA}/properties`).set(auth(sales)).expect(200);
    const denied = await ctx.http().post(`${API}/organizations/${orgA}/properties`).set(auth(sales)).send({}).expect(403);
    expect(denied.body.error.code).toBe('PERMISSION_DENIED');
    await ctx.http().post(`${API}/organizations/${orgA}/properties/${listingA}/publish`).set(auth(sales)).expect(403);
    await ctx.http().post(`${API}/organizations/${orgA}/members`).set(auth(sales)).send({ email: bob.email, role: 'BROKER' }).expect(403);
  });

  it('lets brokers edit only listings assigned to them', async () => {
    // Give org A room for 3 members.
    await ctx
      .http()
      .post(`${API}/organizations/${orgA}/subscription/trial`)
      .set(auth(alice))
      .send({ planCode: 'PROFESSIONAL' })
      .expect(201);
    const broker = await registerUser(ctx);
    await ctx
      .http()
      .post(`${API}/organizations/${orgA}/members`)
      .set(auth(alice))
      .send({ email: broker.email, role: 'BROKER' })
      .expect(201);

    await ctx
      .http()
      .patch(`${API}/organizations/${orgA}/properties/${listingA}`)
      .set(auth(broker))
      .send({ title: 'Broker edit attempt here' })
      .expect(403);
    const own = await createListing(ctx, broker, orgA, { title: 'Broker own listing' });
    await ctx
      .http()
      .patch(`${API}/organizations/${orgA}/properties/${own}`)
      .set(auth(broker))
      .send({ title: 'Broker own listing (edited)' })
      .expect(200);
  });

  it('only the owner can create administrators; the owner cannot be removed', async () => {
    await ctx
      .http()
      .post(`${API}/organizations/${orgA}/subscription/trial`)
      .set(auth(alice))
      .send({ planCode: 'PROFESSIONAL' })
      .expect(201);
    const manager = await registerUser(ctx);
    const other = await registerUser(ctx);
    await ctx
      .http()
      .post(`${API}/organizations/${orgA}/members`)
      .set(auth(alice))
      .send({ email: manager.email, role: 'AGENCY_MANAGER' })
      .expect(201);

    await ctx
      .http()
      .post(`${API}/organizations/${orgA}/members`)
      .set(auth(manager))
      .send({ email: other.email, role: 'ADMIN' })
      .expect(403);
    await ctx.http().delete(`${API}/organizations/${orgA}/members/${alice.id}`).set(auth(manager)).expect(403);
    await ctx.http().post(`${API}/organizations/${orgA}/members`).set(auth(alice)).send({ email: other.email, role: 'ADMIN' }).expect(201);
  });

  it("does not show another tenant's leads", async () => {
    await publish(ctx, alice, orgA, listingA).expect(200);
    await ctx
      .http()
      .post(`${API}/properties/${listingA}/inquiries`)
      .set(auth(bob))
      .send({ message: 'Is this still available?' })
      .expect(201);
    const a = await ctx.http().get(`${API}/organizations/${orgA}/inquiries`).set(auth(alice)).expect(200);
    const b = await ctx.http().get(`${API}/organizations/${orgB}/inquiries`).set(auth(bob)).expect(200);
    expect(a.body.data.items).toHaveLength(1);
    expect(b.body.data.items).toHaveLength(0);
  });

  it('blocks platform-admin endpoints for ordinary users', async () => {
    await ctx.http().post(`${API}/admin/payments/00000000-0000-0000-0000-000000000000/confirm`).set(auth(alice)).expect(403);
  });

  it('rejects storage keys outside the listing prefix (cross-tenant file attach)', async () => {
    // Storage is not configured in tests, so a valid prefix fails with 503,
    // but a foreign prefix must be rejected before storage is touched.
    const r = await ctx
      .http()
      .post(`${API}/organizations/${orgA}/properties/${listingA}/images`)
      .set(auth(alice))
      .send({ storageKey: `orgs/${orgB}/properties/x/evil.jpg` })
      .expect(400);
    expect(r.body.error.code).toBe('INVALID_STORAGE_KEY');
  });
});
