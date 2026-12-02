import { Inject, Injectable, NotImplementedException } from '@nestjs/common';
import { createHmac, createVerify } from 'node:crypto';
import { ENV, type Env } from '../../../config/env';
import { safeEqual } from '../../../common/utils/crypto';
import {
  WebhookVerificationError,
  type CheckoutResult,
  type NormalizedWebhookEvent,
  type PaymentProviderAdapter,
} from '../payment-provider';

/*
 * Ethiopian mobile-money adapters.
 *
 * STATUS: integration architecture only. Checkout creation needs merchant
 * onboarding (app id, merchant code, keys) and validation against each
 * provider's sandbox, which is not available in this repository. Until then
 * `createCheckout` refuses with 501 instead of pretending to take payment, and
 * the adapter reports `isConfigured() === false` so the API never offers it.
 * See docs/deployment/payments.md for the go-live checklist.
 */

function header(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const v = headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

/** Telebirr (Ethio Telecom) — H5/C2B web checkout with RSA-signed notifications. */
@Injectable()
export class TelebirrAdapter implements PaymentProviderAdapter {
  readonly code = 'TELEBIRR' as const;
  readonly supportedCurrencies = ['ETB'] as const;

  constructor(@Inject(ENV) private readonly env: Env) {}

  isConfigured(): boolean {
    return false; // flip to the credential check once sandbox-validated (see docs)
  }

  async createCheckout(): Promise<CheckoutResult> {
    throw new NotImplementedException({
      code: 'PROVIDER_NOT_AVAILABLE',
      message: 'Telebirr checkout is not activated yet. Configure merchant credentials and complete sandbox validation.',
    });
  }

  /**
   * Verifies the notification signature: all fields except `sign`/`sign_type`,
   * sorted by key, joined as k=v with '&', verified with SHA256withRSA against
   * the Telebirr public key. Confirm field names against the current Telebirr
   * merchant documentation before go-live.
   */
  async parseWebhook(rawBody: Buffer): Promise<NormalizedWebhookEvent> {
    if (!this.env.TELEBIRR_PUBLIC_KEY_PEM) throw new WebhookVerificationError('Telebirr not configured');
    const payload = JSON.parse(rawBody.toString('utf8')) as Record<string, string>;
    const { sign, sign_type: _signType, ...fields } = payload;
    if (!sign) throw new WebhookVerificationError('Missing signature');
    const canonical = Object.keys(fields)
      .sort()
      .map((k) => `${k}=${fields[k]}`)
      .join('&');
    const ok = createVerify('RSA-SHA256').update(canonical).verify(this.env.TELEBIRR_PUBLIC_KEY_PEM, sign, 'base64');
    if (!ok) throw new WebhookVerificationError('Signature mismatch');

    const status = fields.trade_status;
    return {
      eventId: `${fields.merch_order_id}:${fields.trans_id ?? status}`,
      type: `telebirr.${status}`,
      paymentId: fields.merch_order_id,
      providerRef: fields.payment_order_id ?? fields.trans_id,
      amount: fields.total_amount,
      currency: fields.trans_currency ?? 'ETB',
      outcome: status === 'Completed' ? 'succeeded' : status === 'Failure' ? 'failed' : 'ignored',
    };
  }
}

/** CBE Birr (Commercial Bank of Ethiopia) — HMAC-signed callbacks. */
@Injectable()
export class CbeBirrAdapter implements PaymentProviderAdapter {
  readonly code = 'CBE_BIRR' as const;
  readonly supportedCurrencies = ['ETB'] as const;

  constructor(@Inject(ENV) private readonly env: Env) {}

  isConfigured(): boolean {
    return false; // see note above
  }

  async createCheckout(): Promise<CheckoutResult> {
    throw new NotImplementedException({
      code: 'PROVIDER_NOT_AVAILABLE',
      message: 'CBE Birr checkout is not activated yet. Configure merchant credentials and complete sandbox validation.',
    });
  }

  async parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<NormalizedWebhookEvent> {
    const secret = this.env.CBE_BIRR_WEBHOOK_SECRET;
    const sig = header(headers, 'x-signature');
    if (!secret || !sig) throw new WebhookVerificationError('Missing signature');
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    if (!safeEqual(sig, expected)) throw new WebhookVerificationError('Signature mismatch');
    const p = JSON.parse(rawBody.toString('utf8')) as Record<string, string>;
    return {
      eventId: p.transactionId ?? `${p.referenceId}:${p.status}`,
      type: `cbebirr.${p.status}`,
      paymentId: p.referenceId,
      providerRef: p.transactionId,
      amount: p.amount,
      currency: 'ETB',
      outcome: p.status === 'SUCCESS' ? 'succeeded' : p.status === 'FAILED' ? 'failed' : 'ignored',
    };
  }
}
