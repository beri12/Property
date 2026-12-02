import type { PaymentProvider } from '../../generated/prisma/enums';

export interface CheckoutRequest {
  paymentId: string;
  /** Decimal string in major units, e.g. "1499.00" */
  amount: string;
  currency: string;
  description: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutResult {
  providerRef?: string;
  /** Hosted payment page to send the customer to. */
  redirectUrl?: string;
  /** Human instructions (bank transfer, USSD…). */
  instructions?: string;
}

export interface NormalizedWebhookEvent {
  eventId: string;
  type: string;
  outcome: 'succeeded' | 'failed' | 'ignored';
  /** Our Payment.id when the provider echoes metadata back. */
  paymentId?: string;
  providerRef?: string;
  /** Amount/currency as reported by the provider, used for reconciliation. */
  amount?: string;
  currency?: string;
  failureReason?: string;
}

export class WebhookVerificationError extends Error {}

/**
 * Adapter contract implemented by each payment provider. Adapters must:
 *  - never mark anything paid themselves (BillingService does that),
 *  - verify webhook authenticity cryptographically before returning an event,
 *  - report the amount/currency so payments can be reconciled.
 */
export interface PaymentProviderAdapter {
  readonly code: PaymentProvider;
  readonly supportedCurrencies: readonly string[];
  isConfigured(): boolean;
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<NormalizedWebhookEvent>;
}

export const PAYMENT_PROVIDERS = Symbol('PAYMENT_PROVIDERS');

/** Converts a decimal string to integer minor units without floating point. */
export function toMinorUnits(amount: string, decimals = 2): number {
  const [whole, frac = ''] = amount.split('.');
  return Number(whole) * 10 ** decimals + Number((frac + '0'.repeat(decimals)).slice(0, decimals));
}

export function fromMinorUnits(minor: number, decimals = 2): string {
  const neg = minor < 0;
  const s = Math.abs(minor)
    .toString()
    .padStart(decimals + 1, '0');
  return `${neg ? '-' : ''}${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
}
