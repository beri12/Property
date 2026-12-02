import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../../../config/env';
import {
  WebhookVerificationError,
  type CheckoutRequest,
  type CheckoutResult,
  type NormalizedWebhookEvent,
  type PaymentProviderAdapter,
} from '../payment-provider';

/**
 * Bank transfer / cash. The customer receives instructions and a reference;
 * a finance administrator confirms receipt via
 * `POST /admin/payments/:id/confirm`. Works in every market with no credentials.
 */
@Injectable()
export class ManualAdapter implements PaymentProviderAdapter {
  readonly code = 'MANUAL' as const;
  readonly supportedCurrencies = ['ETB', 'GBP', 'EUR', 'AED', 'USD'] as const;

  constructor(@Inject(ENV) private readonly env: Env) {}

  isConfigured(): boolean {
    return true;
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    const reference = `EX-${req.paymentId.slice(0, 8).toUpperCase()}`;
    return {
      providerRef: reference,
      instructions: `${this.env.MANUAL_PAYMENT_INSTRUCTIONS} Amount: ${req.currency} ${req.amount}. Reference: ${reference}.`,
    };
  }

  async parseWebhook(): Promise<NormalizedWebhookEvent> {
    throw new WebhookVerificationError('Manual payments have no webhooks');
  }
}
