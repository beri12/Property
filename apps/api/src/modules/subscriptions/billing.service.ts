import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { CheckoutInput, Entitlements, SubscriptionDto, SubscriptionPlanDto } from '@estatex/shared';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InquiriesService } from '../inquiries/inquiries.service';
import {
  PAYMENT_PROVIDERS,
  WebhookVerificationError,
  type NormalizedWebhookEvent,
  type PaymentProviderAdapter,
} from '../payments/payment-provider';
import { Prisma, type PaymentProvider, type Subscription, type SubscriptionPlan } from '../../generated/prisma/client';

type Tx = Prisma.TransactionClient;
const GRACE_DAYS = 7;

function addInterval(from: Date, interval: 'MONTHLY' | 'ANNUAL'): Date {
  const d = new Date(from);
  if (interval === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

export function toSubscriptionDto(s: Subscription & { plan: SubscriptionPlan }): SubscriptionDto {
  return {
    id: s.id,
    planCode: s.plan.code,
    planName: s.plan.name,
    status: s.status,
    interval: s.interval,
    currency: s.currency as SubscriptionDto['currency'],
    currentPeriodStart: s.currentPeriodStart.toISOString(),
    currentPeriodEnd: s.currentPeriodEnd.toISOString(),
    trialEndsAt: s.trialEndsAt?.toISOString() ?? null,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
  };
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly adapters: Map<PaymentProvider, PaymentProviderAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly inquiries: InquiriesService,
    @Inject(ENV) private readonly env: Env,
    @Inject(PAYMENT_PROVIDERS) adapters: PaymentProviderAdapter[],
  ) {
    this.adapters = new Map(adapters.map((a) => [a.code, a]));
  }

  /* ------------------------------- plans ------------------------------- */

  async listPlans(): Promise<SubscriptionPlanDto[]> {
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: { isPublic: true },
      orderBy: { sortOrder: 'asc' },
      include: { prices: true },
    });
    return plans.map((p) => ({
      code: p.code,
      name: p.name,
      description: p.description,
      entitlements: p.entitlements as unknown as Entitlements,
      trialDays: p.trialDays,
      prices: p.prices.map((pr) => ({
        currency: pr.currency as SubscriptionPlanDto['prices'][number]['currency'],
        interval: pr.interval,
        amount: pr.amount.toFixed(2),
      })),
    }));
  }

  /** Payment providers offered for an organization's country (configured ones only). */
  async availableProviders(orgId: string): Promise<{ code: PaymentProvider; currencies: readonly string[] }[]> {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const country = await this.prisma.country.findUnique({ where: { code: org.countryCode } });
    return (country?.paymentProviders ?? [])
      .map((code) => this.adapters.get(code))
      .filter((a): a is PaymentProviderAdapter => !!a && a.isConfigured())
      .map((a) => ({ code: a.code, currencies: a.supportedCurrencies }));
  }

  /* --------------------------- subscriptions --------------------------- */

  async current(orgId: string): Promise<SubscriptionDto | null> {
    const now = new Date();
    const s = await this.prisma.subscription.findFirst({
      where: { organizationId: orgId, currentPeriodStart: { lte: now }, status: { not: 'EXPIRED' } },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });
    return s ? toSubscriptionDto(s) : null;
  }

  async startTrial(orgId: string, actorId: string, planCode: string): Promise<SubscriptionDto> {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
    if (!plan || plan.code === 'FREE' || plan.trialDays <= 0) {
      throw new BadRequestException({ code: 'TRIAL_UNAVAILABLE', message: 'This plan has no free trial' });
    }
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: org.countryCode } });
    const sub = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orgId}))`;
      const previous = await tx.subscription.count({ where: { organizationId: orgId } });
      if (previous > 0)
        throw new ConflictException({ code: 'TRIAL_USED', message: 'This organization has already used its trial or subscribed' });
      const now = new Date();
      const end = new Date(now.getTime() + plan.trialDays * 86_400_000);
      return tx.subscription.create({
        data: {
          organizationId: orgId,
          planId: plan.id,
          status: 'TRIALING',
          interval: 'MONTHLY',
          currency: country.defaultCurrency,
          amount: new Prisma.Decimal(0),
          provider: 'MANUAL',
          currentPeriodStart: now,
          currentPeriodEnd: end,
          trialEndsAt: end,
        },
        include: { plan: true },
      });
    });
    await this.audit.record({
      actorId,
      organizationId: orgId,
      action: 'subscription.trial_started',
      entityType: 'Subscription',
      entityId: sub.id,
    });
    return toSubscriptionDto(sub);
  }

  async cancel(orgId: string, actorId: string): Promise<SubscriptionDto> {
    const current = await this.prisma.subscription.findFirst({
      where: { organizationId: orgId, status: { in: ['ACTIVE', 'TRIALING', 'GRACE_PERIOD', 'PAST_DUE'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!current) throw new NotFoundException({ code: 'NO_SUBSCRIPTION', message: 'No active subscription' });
    const s = await this.prisma.subscription.update({
      where: { id: current.id },
      data: { cancelAtPeriodEnd: true, canceledAt: new Date() },
      include: { plan: true },
    });
    await this.audit.record({
      actorId,
      organizationId: orgId,
      action: 'subscription.canceled',
      entityType: 'Subscription',
      entityId: s.id,
    });
    return toSubscriptionDto(s);
  }

  /* ------------------------------ checkout ------------------------------ */

  async checkout(
    orgId: string,
    actorId: string,
    input: Required<Omit<CheckoutInput, 'couponCode'>> & { couponCode?: string },
    idempotencyKey?: string,
  ) {
    const adapter = this.adapters.get(input.provider);
    const allowed = await this.availableProviders(orgId);
    if (!adapter || !allowed.some((a) => a.code === input.provider)) {
      throw new BadRequestException({
        code: 'PROVIDER_UNAVAILABLE',
        message: `${input.provider} is not available for this organization's country`,
      });
    }
    if (!adapter.supportedCurrencies.includes(input.currency)) {
      throw new BadRequestException({ code: 'CURRENCY_UNSUPPORTED', message: `${input.provider} does not support ${input.currency}` });
    }

    if (idempotencyKey) {
      const existing = await this.prisma.payment.findUnique({ where: { idempotencyKey: `${orgId}:${idempotencyKey}` } });
      if (existing) return this.checkoutResponse(existing.id, existing.status, null, null);
    }

    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code: input.planCode }, include: { prices: true } });
    const price = plan?.prices.find((p) => p.currency === input.currency && p.interval === input.interval);
    if (!plan || !price) {
      throw new BadRequestException({
        code: 'PRICE_UNAVAILABLE',
        message: `No ${input.interval.toLowerCase()} ${input.currency} price for this plan`,
      });
    }

    let discount = new Prisma.Decimal(0);
    let couponId: string | undefined;
    if (input.couponCode) {
      const c = await this.prisma.coupon.findUnique({ where: { code: input.couponCode.toUpperCase() } });
      const now = new Date();
      const valid =
        c &&
        c.isActive &&
        c.validFrom <= now &&
        (!c.validUntil || c.validUntil > now) &&
        (c.maxRedemptions === null || c.redemptions < c.maxRedemptions) &&
        (c.discountType === 'PERCENT' || c.currency === input.currency);
      if (!valid) throw new BadRequestException({ code: 'INVALID_COUPON', message: 'This coupon is invalid or expired' });
      couponId = c.id;
      discount =
        c.discountType === 'PERCENT' ? price.amount.mul(c.value).div(100).toDecimalPlaces(2) : Prisma.Decimal.min(c.value, price.amount);
    }
    const total = price.amount.sub(discount);

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const { payment } = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({
        data: {
          number: await this.nextInvoiceNumber(tx),
          organizationId: orgId,
          status: 'OPEN',
          currency: input.currency,
          subtotal: price.amount,
          discount,
          total,
          dueAt: new Date(Date.now() + 7 * 86_400_000),
        },
      });
      const payment = await tx.payment.create({
        data: {
          organizationId: orgId,
          invoiceId: invoice.id,
          provider: input.provider,
          currency: input.currency,
          amount: total,
          idempotencyKey: `${orgId}:${idempotencyKey ?? randomUUID()}`,
          purpose: { kind: 'subscription', planCode: plan.code, interval: input.interval, couponId: couponId ?? null },
        },
      });
      return { payment };
    });

    const result = await adapter.createCheckout({
      paymentId: payment.id,
      amount: total.toFixed(2),
      currency: input.currency,
      description: `EstateX ${plan.name} (${input.interval.toLowerCase()}) — ${org.name}`,
      customerEmail: org.email ?? undefined,
      successUrl: `${this.env.PUBLIC_WEB_URL}/workspace/${orgId}/billing?payment=${payment.id}&status=success`,
      cancelUrl: `${this.env.PUBLIC_WEB_URL}/workspace/${orgId}/billing?payment=${payment.id}&status=cancelled`,
    });
    if (result.providerRef) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { providerRef: result.providerRef } });
    }
    await this.audit.record({
      actorId,
      organizationId: orgId,
      action: 'billing.checkout_created',
      entityType: 'Payment',
      entityId: payment.id,
      metadata: { plan: plan.code, provider: input.provider },
    });
    return this.checkoutResponse(payment.id, payment.status, result.redirectUrl ?? null, result.instructions ?? null);
  }

  private checkoutResponse(paymentId: string, status: string, redirectUrl: string | null, instructions: string | null) {
    return { paymentId, status, redirectUrl, instructions };
  }

  private async nextInvoiceNumber(tx: Tx): Promise<string> {
    const year = new Date().getUTCFullYear();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('invoice-number'))`;
    const count = await tx.invoice.count({ where: { number: { startsWith: `INV-${year}-` } } });
    return `INV-${year}-${String(count + 1).padStart(6, '0')}`;
  }

  /* ------------------------- payment confirmation ------------------------ */

  /**
   * Marks a payment as received and activates/extends the subscription.
   * Idempotent: a second call for the same payment is a no-op. Amount and
   * currency are reconciled against what we charged.
   */
  async markPaymentSucceeded(
    paymentId: string,
    reported: { amount?: string; currency?: string; providerRef?: string; confirmedById?: string },
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' });
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${payment.organizationId}))`;
      const fresh = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (fresh.status === 'SUCCEEDED') return null;

      if (reported.currency && reported.currency !== fresh.currency) {
        throw new ConflictException({
          code: 'RECONCILIATION_MISMATCH',
          message: `Currency mismatch: expected ${fresh.currency}, got ${reported.currency}`,
        });
      }
      if (reported.amount && !new Prisma.Decimal(reported.amount).equals(fresh.amount)) {
        throw new ConflictException({
          code: 'RECONCILIATION_MISMATCH',
          message: `Amount mismatch: expected ${fresh.amount.toFixed(2)}, got ${reported.amount}`,
        });
      }

      const now = new Date();
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'SUCCEEDED', providerRef: reported.providerRef ?? fresh.providerRef, confirmedById: reported.confirmedById },
      });

      const purpose = fresh.purpose as { kind: string; planCode: string; interval: 'MONTHLY' | 'ANNUAL'; couponId: string | null };
      if (purpose.kind !== 'subscription') return null;
      if (purpose.couponId) await tx.coupon.update({ where: { id: purpose.couponId }, data: { redemptions: { increment: 1 } } });

      const plan = await tx.subscriptionPlan.findUniqueOrThrow({ where: { code: purpose.planCode } });
      const current = await tx.subscription.findFirst({
        where: {
          organizationId: fresh.organizationId,
          status: { in: ['ACTIVE', 'TRIALING', 'GRACE_PERIOD', 'PAST_DUE'] },
          currentPeriodStart: { lte: now },
        },
        orderBy: { createdAt: 'desc' },
        include: { plan: true },
      });

      let start = now;
      const paidPeriodRunning = current?.status === 'ACTIVE' && current.currentPeriodEnd > now;
      if (current && paidPeriodRunning && (current.planId === plan.id || plan.sortOrder < current.plan.sortOrder)) {
        // Early renewal or downgrade: the new period starts when the paid one
        // ends; the current one stays in force until then.
        start = current.currentPeriodEnd;
        await tx.subscription.update({ where: { id: current.id }, data: { cancelAtPeriodEnd: true } });
      } else if (current) {
        // Upgrade, or paying after trial/grace: switch immediately (no proration yet).
        await tx.subscription.update({ where: { id: current.id }, data: { status: 'EXPIRED', canceledAt: now } });
      }

      const sub = await tx.subscription.create({
        data: {
          organizationId: fresh.organizationId,
          planId: plan.id,
          status: 'ACTIVE',
          interval: purpose.interval,
          currency: fresh.currency,
          amount: fresh.amount,
          provider: fresh.provider,
          providerRef: fresh.providerRef,
          currentPeriodStart: start,
          currentPeriodEnd: addInterval(start, purpose.interval),
        },
      });
      if (fresh.invoiceId) {
        await tx.invoice.update({
          where: { id: fresh.invoiceId },
          data: {
            status: 'PAID',
            paidAt: now,
            subscriptionId: sub.id,
            periodStart: sub.currentPeriodStart,
            periodEnd: sub.currentPeriodEnd,
          },
        });
      }
      return { organizationId: fresh.organizationId, subscriptionId: sub.id };
    });

    if (result) {
      await this.inquiries.unlockWithinQuota(result.organizationId);
      await this.audit.record({
        actorId: reported.confirmedById,
        organizationId: result.organizationId,
        action: 'billing.payment_succeeded',
        entityType: 'Payment',
        entityId: paymentId,
      });
      const org = await this.prisma.organization.findUnique({ where: { id: result.organizationId } });
      if (org?.email)
        await this.notifications.send({ channel: 'email', to: org.email, template: 'payment_succeeded', data: { paymentId } });
    }
  }

  async markPaymentFailed(paymentId: string, reason: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { organization: true } });
    if (!payment || payment.status !== 'PENDING') return;
    await this.prisma.$transaction([
      this.prisma.payment.update({ where: { id: paymentId }, data: { status: 'FAILED', failureReason: reason } }),
      ...(payment.invoiceId ? [this.prisma.invoice.update({ where: { id: payment.invoiceId }, data: { status: 'VOID' } })] : []),
    ]);
    if (payment.organization.email) {
      await this.notifications.send({
        channel: 'email',
        to: payment.organization.email,
        template: 'payment_failed',
        data: { paymentId, reason },
      });
    }
  }

  /* ------------------------------- webhooks ------------------------------ */

  /**
   * Verifies, records (once) and processes a provider webhook. Duplicate
   * deliveries are acknowledged without reprocessing.
   */
  async handleWebhook(provider: PaymentProvider, rawBody: Buffer, headers: Record<string, string | string[] | undefined>) {
    const adapter = this.adapters.get(provider);
    if (!adapter) throw new NotFoundException({ code: 'UNKNOWN_PROVIDER', message: 'Unknown provider' });

    let event: NormalizedWebhookEvent;
    try {
      event = await adapter.parseWebhook(rawBody, headers);
    } catch (err) {
      if (err instanceof WebhookVerificationError || err instanceof SyntaxError) {
        this.logger.warn(`Rejected ${provider} webhook: ${err.message}`);
        throw new BadRequestException({ code: 'INVALID_WEBHOOK', message: 'Webhook verification failed' });
      }
      throw err;
    }

    const record = await this.prisma.paymentWebhookEvent.upsert({
      where: { provider_eventId: { provider, eventId: event.eventId } },
      create: {
        provider,
        eventId: event.eventId,
        type: event.type,
        payload: JSON.parse(rawBody.toString('utf8')) as Prisma.InputJsonValue,
      },
      update: {},
    });
    if (record.processedAt) return { received: true, duplicate: true };

    try {
      const payment = event.paymentId
        ? await this.prisma.payment.findUnique({ where: { id: event.paymentId } }).catch(() => null)
        : event.providerRef
          ? await this.prisma.payment.findFirst({ where: { provider, providerRef: event.providerRef } })
          : null;
      // A provider may only settle payments that were created with that provider.
      if (payment && payment.provider !== provider) {
        throw new ConflictException({ code: 'PROVIDER_MISMATCH', message: 'Webhook provider does not match the payment' });
      }
      const paymentId = payment?.id;
      if (event.outcome !== 'ignored' && paymentId) {
        if (event.outcome === 'succeeded') {
          await this.markPaymentSucceeded(paymentId, { amount: event.amount, currency: event.currency, providerRef: event.providerRef });
        } else {
          await this.markPaymentFailed(paymentId, event.failureReason ?? event.type);
        }
      }
      await this.prisma.paymentWebhookEvent.update({ where: { id: record.id }, data: { processedAt: new Date(), error: null } });
    } catch (err) {
      await this.prisma.paymentWebhookEvent.update({ where: { id: record.id }, data: { error: (err as Error).message } });
      throw err; // non-2xx makes the provider retry
    }
    return { received: true };
  }

  /* ------------------------------ lifecycle ------------------------------ */

  /** Moves expired periods into grace / expiry. Run hourly by the scheduler. */
  async runLifecycle(now = new Date()): Promise<{ toGrace: number; expired: number }> {
    const ended = await this.prisma.subscription.findMany({
      where: { status: { in: ['ACTIVE', 'TRIALING'] }, currentPeriodEnd: { lte: now } },
    });
    let toGrace = 0;
    let expired = 0;
    for (const s of ended) {
      if (s.cancelAtPeriodEnd || s.status === 'TRIALING') {
        await this.prisma.subscription.update({ where: { id: s.id }, data: { status: 'EXPIRED' } });
        expired++;
      } else {
        await this.prisma.subscription.update({
          where: { id: s.id },
          data: { status: 'GRACE_PERIOD', graceEndsAt: new Date(s.currentPeriodEnd.getTime() + GRACE_DAYS * 86_400_000) },
        });
        toGrace++;
      }
    }
    const r = await this.prisma.subscription.updateMany({
      where: { status: { in: ['GRACE_PERIOD', 'PAST_DUE'] }, graceEndsAt: { lte: now } },
      data: { status: 'EXPIRED' },
    });
    expired += r.count;
    return { toGrace, expired };
  }

  async invoices(orgId: string) {
    const rows = await this.prisma.invoice.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((i) => ({
      id: i.id,
      number: i.number,
      status: i.status,
      currency: i.currency,
      subtotal: i.subtotal.toFixed(2),
      discount: i.discount.toFixed(2),
      total: i.total.toFixed(2),
      periodStart: i.periodStart?.toISOString() ?? null,
      periodEnd: i.periodEnd?.toISOString() ?? null,
      paidAt: i.paidAt?.toISOString() ?? null,
      createdAt: i.createdAt.toISOString(),
    }));
  }

  async payments(orgId: string) {
    const rows = await this.prisma.payment.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((p) => ({
      id: p.id,
      provider: p.provider,
      status: p.status,
      currency: p.currency,
      amount: p.amount.toFixed(2),
      providerRef: p.providerRef,
      failureReason: p.failureReason,
      createdAt: p.createdAt.toISOString(),
    }));
  }
}
