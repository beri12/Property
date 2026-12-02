import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ENV, type Env } from '../../../config/env';
import { safeEqual } from '../../../common/utils/crypto';
import {
  fromMinorUnits,
  toMinorUnits,
  WebhookVerificationError,
  type CheckoutRequest,
  type CheckoutResult,
  type NormalizedWebhookEvent,
  type PaymentProviderAdapter,
} from '../payment-provider';

const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Stripe Checkout (one-off payment per billing period, so renewal logic is the
 * same for every provider). Uses the REST API directly to avoid SDK lock-in.
 * Available only where Stripe supports the merchant's country (UK, IE, UAE…),
 * never assumed for Ethiopia.
 */
@Injectable()
export class StripeAdapter implements PaymentProviderAdapter {
  readonly code = 'STRIPE' as const;
  readonly supportedCurrencies = ['GBP', 'EUR', 'AED', 'USD'] as const;

  constructor(@Inject(ENV) private readonly env: Env) {}

  isConfigured(): boolean {
    return !!(this.env.STRIPE_SECRET_KEY && this.env.STRIPE_WEBHOOK_SECRET);
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const body = new URLSearchParams({
      mode: 'payment',
      success_url: req.successUrl,
      cancel_url: req.cancelUrl,
      client_reference_id: req.paymentId,
      'metadata[paymentId]': req.paymentId,
      'payment_intent_data[metadata][paymentId]': req.paymentId,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': req.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(toMinorUnits(req.amount)),
      'line_items[0][price_data][product_data][name]': req.description,
    });
    if (req.customerEmail) body.set('customer_email', req.customerEmail);

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `checkout-${req.paymentId}`,
      },
      body,
    });
    const json = (await res.json()) as { id?: string; url?: string; error?: { message: string } };
    if (!res.ok || !json.id) throw new Error(`Stripe checkout failed: ${json.error?.message ?? res.status}`);
    return { providerRef: json.id, redirectUrl: json.url };
  }

  /** Implements Stripe's documented `Stripe-Signature` (v1, HMAC-SHA256) scheme. */
  verifySignature(rawBody: Buffer, header: string | undefined, nowSeconds = Math.floor(Date.now() / 1000)): void {
    if (!header || !this.env.STRIPE_WEBHOOK_SECRET) throw new WebhookVerificationError('Missing signature');
    const parts = header.split(',').map((p) => p.split('=') as [string, string]);
    const timestamp = Number(parts.find(([k]) => k === 't')?.[1]);
    const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
    if (!timestamp || !signatures.length) throw new WebhookVerificationError('Malformed signature header');
    if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS)
      throw new WebhookVerificationError('Signature timestamp outside tolerance');
    const expected = createHmac('sha256', this.env.STRIPE_WEBHOOK_SECRET)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');
    if (!signatures.some((s) => safeEqual(s, expected))) throw new WebhookVerificationError('Signature mismatch');
  }

  async parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<NormalizedWebhookEvent> {
    const sig = headers['stripe-signature'];
    this.verifySignature(rawBody, Array.isArray(sig) ? sig[0] : sig);
    const event = JSON.parse(rawBody.toString('utf8')) as {
      id: string;
      type: string;
      data: { object: Record<string, unknown> & { metadata?: Record<string, string> } };
    };
    const obj = event.data.object;
    const base = { eventId: event.id, type: event.type, paymentId: obj.metadata?.paymentId };

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if (obj.payment_status !== 'paid') return { ...base, outcome: 'ignored' };
        return {
          ...base,
          outcome: 'succeeded',
          providerRef: String(obj.id),
          amount: fromMinorUnits(Number(obj.amount_total)),
          currency: String(obj.currency).toUpperCase(),
        };
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed':
        return { ...base, outcome: 'failed', providerRef: String(obj.id), failureReason: event.type };
      default:
        return { ...base, outcome: 'ignored' };
    }
  }
}
