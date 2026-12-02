import { createHmac } from 'node:crypto';
import { Prisma } from '../src/generated/prisma/client';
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

function stripeSignature(body: string, secret = 'whsec_test_secret', t = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

describe('Subscriptions, entitlements & payments (e2e)', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let orgId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(() => ctx.app.close());

  beforeEach(async () => {
    await resetData(ctx.prisma);
    owner = await registerUser(ctx);
    orgId = await createOrg(ctx, owner);
  });

  it('lists public plans with per-currency prices', async () => {
    const r = await ctx.http().get(`${API}/plans`).expect(200);
    const codes = r.body.data.map((p: { code: string }) => p.code);
    expect(codes).toEqual(['FREE', 'STARTER', 'PROFESSIONAL', 'BUSINESS', 'ENTERPRISE']);
    const starter = r.body.data.find((p: { code: string }) => p.code === 'STARTER');
    expect(starter.prices).toEqual(expect.arrayContaining([{ currency: 'ETB', interval: 'MONTHLY', amount: '1500.00' }]));
  });

  it('enforces the Free plan listing limit on the backend (2 active listings)', async () => {
    const ids = [await createListing(ctx, owner, orgId), await createListing(ctx, owner, orgId), await createListing(ctx, owner, orgId)];
    await publish(ctx, owner, orgId, ids[0]).expect(200);
    await publish(ctx, owner, orgId, ids[1]).expect(200);
    const blocked = await publish(ctx, owner, orgId, ids[2]).expect(402);
    expect(blocked.body.error).toMatchObject({ code: 'PLAN_LIMIT_REACHED', details: { entitlement: 'maxActiveListings', limit: 2 } });

    // Archiving frees a slot.
    await ctx.http().post(`${API}/organizations/${orgId}/properties/${ids[0]}/archive`).set(auth(owner)).expect(200);
    await publish(ctx, owner, orgId, ids[2]).expect(200);

    const usage = await ctx.http().get(`${API}/organizations/${orgId}/subscription/usage`).set(auth(owner)).expect(200);
    expect(usage.body.data.usage.activeListings).toBe(2);
  });

  it('cannot exceed the limit with concurrent publish requests', async () => {
    const ids = await Promise.all([1, 2, 3, 4, 5].map(() => createListing(ctx, owner, orgId)));
    const results = await Promise.all(ids.map((id) => publish(ctx, owner, orgId, id)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 402)).toHaveLength(3);
    expect(await ctx.prisma.property.count({ where: { organizationId: orgId, status: 'PUBLISHED' } })).toBe(2);
  });

  it('enforces the team member limit', async () => {
    const other = await registerUser(ctx);
    const r = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/members`)
      .set(auth(owner))
      .send({ email: other.email, role: 'BROKER' })
      .expect(402);
    expect(r.body.error.details.entitlement).toBe('maxTeamMembers');
  });

  it('starts a one-time trial that raises limits', async () => {
    const trial = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/trial`)
      .set(auth(owner))
      .send({ planCode: 'PROFESSIONAL' })
      .expect(201);
    expect(trial.body.data).toMatchObject({ status: 'TRIALING', planCode: 'PROFESSIONAL' });
    await ctx.http().post(`${API}/organizations/${orgId}/subscription/trial`).set(auth(owner)).send({ planCode: 'BUSINESS' }).expect(409);
    const usage = await ctx.http().get(`${API}/organizations/${orgId}/subscription/usage`).set(auth(owner)).expect(200);
    expect(usage.body.data.entitlements.maxActiveListings).toBe(50);
  });

  it('only offers payment providers available in the organization country', async () => {
    const r = await ctx.http().get(`${API}/organizations/${orgId}/subscription/providers`).set(auth(owner)).expect(200);
    // Ethiopia: Telebirr/CBE Birr are not activated yet; Stripe is not offered in ET.
    expect(r.body.data.map((p: { code: string }) => p.code)).toEqual(['MANUAL']);
    const stripe = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/checkout`)
      .set(auth(owner))
      .send({ planCode: 'STARTER', interval: 'MONTHLY', currency: 'ETB', provider: 'STRIPE' })
      .expect(400);
    expect(stripe.body.error.code).toBe('PROVIDER_UNAVAILABLE');
  });

  it('manual bank-transfer checkout stays pending until a finance admin confirms it', async () => {
    const checkout = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/checkout`)
      .set(auth(owner))
      .set('Idempotency-Key', 'order-1')
      .send({ planCode: 'STARTER', interval: 'MONTHLY', currency: 'ETB', provider: 'MANUAL' })
      .expect(201);
    expect(checkout.body.data).toMatchObject({ status: 'PENDING', redirectUrl: null });
    expect(checkout.body.data.instructions).toContain('ETB 1500.00');

    // Same idempotency key → same payment, no duplicate invoice.
    const retry = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/checkout`)
      .set(auth(owner))
      .set('Idempotency-Key', 'order-1')
      .send({ planCode: 'STARTER', interval: 'MONTHLY', currency: 'ETB', provider: 'MANUAL' })
      .expect(201);
    expect(retry.body.data.paymentId).toBe(checkout.body.data.paymentId);
    expect(await ctx.prisma.invoice.count({ where: { organizationId: orgId } })).toBe(1);

    // A pending payment is not a subscription.
    let sub = await ctx.http().get(`${API}/organizations/${orgId}/subscription`).set(auth(owner)).expect(200);
    expect(sub.body.data).toBeNull();

    const admin = await registerUser(ctx);
    await ctx.prisma.user.update({ where: { id: admin.id }, data: { platformRole: 'FINANCE_ADMIN' } });
    const adminLogin = await ctx.http().post(`${API}/auth/login`).send({ email: admin.email, password: admin.password }).expect(200);
    const adminAuth = { Authorization: `Bearer ${adminLogin.body.data.tokens.accessToken}` };

    await ctx.http().post(`${API}/admin/payments/${checkout.body.data.paymentId}/confirm`).set(adminAuth).expect(200);
    await ctx.http().post(`${API}/admin/payments/${checkout.body.data.paymentId}/confirm`).set(adminAuth).expect(200); // idempotent

    sub = await ctx.http().get(`${API}/organizations/${orgId}/subscription`).set(auth(owner)).expect(200);
    expect(sub.body.data).toMatchObject({ planCode: 'STARTER', status: 'ACTIVE', currency: 'ETB' });
    expect(await ctx.prisma.subscription.count({ where: { organizationId: orgId } })).toBe(1);
    const invoices = await ctx.http().get(`${API}/organizations/${orgId}/subscription/invoices`).set(auth(owner)).expect(200);
    expect(invoices.body.data[0]).toMatchObject({ status: 'PAID', total: '1500.00', currency: 'ETB' });
  });

  it('applies coupons without floating point errors', async () => {
    await ctx.prisma.coupon.create({ data: { code: 'LAUNCH15', discountType: 'PERCENT', value: new Prisma.Decimal(15) } });
    const r = await ctx
      .http()
      .post(`${API}/organizations/${orgId}/subscription/checkout`)
      .set(auth(owner))
      .send({ planCode: 'PROFESSIONAL', interval: 'MONTHLY', currency: 'ETB', provider: 'MANUAL', couponCode: 'launch15' })
      .expect(201);
    const payment = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: r.body.data.paymentId }, include: { invoice: true } });
    expect(payment.amount.toFixed(2)).toBe('3825.00');
    expect(payment.invoice!.discount.toFixed(2)).toBe('675.00');
  });

  describe('Stripe webhooks', () => {
    async function pendingStripePayment(amount = '29.00', currency = 'GBP') {
      const invoice = await ctx.prisma.invoice.create({
        data: { number: `INV-T-${Date.now()}`, organizationId: orgId, status: 'OPEN', currency, subtotal: amount, total: amount },
      });
      return ctx.prisma.payment.create({
        data: {
          organizationId: orgId,
          invoiceId: invoice.id,
          provider: 'STRIPE',
          currency,
          amount: new Prisma.Decimal(amount),
          idempotencyKey: `t-${Date.now()}-${Math.random()}`,
          purpose: { kind: 'subscription', planCode: 'STARTER', interval: 'MONTHLY', couponId: null },
        },
      });
    }

    const completedEvent = (paymentId: string, amountTotal: number, currency = 'gbp', id = 'evt_1') =>
      JSON.stringify({
        id,
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_test_1', payment_status: 'paid', amount_total: amountTotal, currency, metadata: { paymentId } } },
      });

    it('rejects unsigned or badly signed webhooks', async () => {
      const p = await pendingStripePayment();
      const body = completedEvent(p.id, 2900);
      await ctx.http().post(`${API}/webhooks/payments/STRIPE`).set('Content-Type', 'application/json').send(body).expect(400);
      await ctx
        .http()
        .post(`${API}/webhooks/payments/STRIPE`)
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', stripeSignature(body, 'whsec_wrong'))
        .send(body)
        .expect(400);
      const stale = stripeSignature(body, undefined, Math.floor(Date.now() / 1000) - 3600);
      await ctx
        .http()
        .post(`${API}/webhooks/payments/STRIPE`)
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', stale)
        .send(body)
        .expect(400);
      expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
    });

    it('activates the subscription once, even if the webhook is delivered twice', async () => {
      const p = await pendingStripePayment();
      const body = completedEvent(p.id, 2900);
      const send = () =>
        ctx
          .http()
          .post(`${API}/webhooks/payments/STRIPE`)
          .set('Content-Type', 'application/json')
          .set('Stripe-Signature', stripeSignature(body))
          .send(body);
      await send().expect(200);
      const dup = await send().expect(200);
      expect(dup.body.data.duplicate).toBe(true);

      expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('SUCCEEDED');
      expect(await ctx.prisma.subscription.count({ where: { organizationId: orgId, status: 'ACTIVE' } })).toBe(1);
      expect(await ctx.prisma.paymentWebhookEvent.count()).toBe(1);
    });

    it('refuses to activate when the paid amount does not reconcile', async () => {
      const p = await pendingStripePayment();
      const body = completedEvent(p.id, 100, 'gbp', 'evt_short');
      await ctx
        .http()
        .post(`${API}/webhooks/payments/STRIPE`)
        .set('Content-Type', 'application/json')
        .set('Stripe-Signature', stripeSignature(body))
        .send(body)
        .expect(409);
      expect((await ctx.prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('PENDING');
      const evt = await ctx.prisma.paymentWebhookEvent.findFirstOrThrow({ where: { eventId: 'evt_short' } });
      expect(evt.processedAt).toBeNull();
      expect(evt.error).toContain('Amount mismatch');
    });
  });

  describe('lifecycle', () => {
    it('moves lapsed subscriptions to grace, then expires them back to Free limits', async () => {
      await ctx
        .http()
        .post(`${API}/organizations/${orgId}/subscription/checkout`)
        .set(auth(owner))
        .send({ planCode: 'STARTER', interval: 'MONTHLY', currency: 'ETB', provider: 'MANUAL' })
        .expect(201);
      const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { organizationId: orgId } });
      const billing = ctx.app.get((await import('../src/modules/subscriptions/billing.service')).BillingService);
      await billing.markPaymentSucceeded(payment.id, {});

      const sub = await ctx.prisma.subscription.findFirstOrThrow({ where: { organizationId: orgId } });
      const afterEnd = new Date(sub.currentPeriodEnd.getTime() + 1000);
      expect(await billing.runLifecycle(afterEnd)).toEqual({ toGrace: 1, expired: 0 });
      expect((await ctx.prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('GRACE_PERIOD');

      const afterGrace = new Date(afterEnd.getTime() + 8 * 86_400_000);
      expect(await billing.runLifecycle(afterGrace)).toEqual({ toGrace: 0, expired: 1 });
    });
  });

  describe('lead quota', () => {
    it('stores leads over the monthly quota but hides contact details until upgrade', async () => {
      const id = await createListing(ctx, owner, orgId);
      await publish(ctx, owner, orgId, id).expect(200);
      // Pretend 20 leads (the Free quota) already arrived this month.
      const property = await ctx.prisma.property.findUniqueOrThrow({ where: { id } });
      await ctx.prisma.propertyInquiry.createMany({
        data: Array.from({ length: 20 }, () => ({
          propertyId: id,
          organizationId: property.organizationId,
          message: 'earlier lead',
          name: 'x',
          email: 'x@example.com',
        })),
      });

      await ctx
        .http()
        .post(`${API}/properties/${id}/inquiries`)
        .send({ message: 'I would like to view it', name: 'Guest Buyer', email: 'buyer@example.com' })
        .expect(201);

      const list = await ctx.http().get(`${API}/organizations/${orgId}/inquiries?limit=1`).set(auth(owner)).expect(200);
      expect(list.body.data.items[0]).toMatchObject({ email: null, name: null, message: 'Upgrade your plan to view this lead.' });

      // Upgrade (manual payment confirmed) unlocks it.
      await ctx
        .http()
        .post(`${API}/organizations/${orgId}/subscription/checkout`)
        .set(auth(owner))
        .send({ planCode: 'STARTER', interval: 'MONTHLY', currency: 'ETB', provider: 'MANUAL' })
        .expect(201);
      const payment = await ctx.prisma.payment.findFirstOrThrow({ where: { organizationId: orgId } });
      const billing = ctx.app.get((await import('../src/modules/subscriptions/billing.service')).BillingService);
      await billing.markPaymentSucceeded(payment.id, {});

      const after = await ctx.http().get(`${API}/organizations/${orgId}/inquiries?limit=1`).set(auth(owner)).expect(200);
      expect(after.body.data.items[0]).toMatchObject({ email: 'buyer@example.com', name: 'Guest Buyer' });
    });

    it('requires guests to leave contact details', async () => {
      const id = await createListing(ctx, owner, orgId);
      await publish(ctx, owner, orgId, id).expect(200);
      const r = await ctx.http().post(`${API}/properties/${id}/inquiries`).send({ message: 'hello there' }).expect(400);
      expect(r.body.error.code).toBe('CONTACT_REQUIRED');
    });
  });
});
