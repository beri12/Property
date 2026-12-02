import { createHmac } from 'node:crypto';
import { fromMinorUnits, toMinorUnits, WebhookVerificationError } from './payment-provider';
import { StripeAdapter } from './providers/stripe.adapter';
import type { Env } from '../../config/env';

describe('money minor units', () => {
  it.each([
    ['0.00', 0],
    ['29.00', 2900],
    ['0.10', 10],
    ['1499.99', 149999],
    ['12500000', 1250000000],
    ['19.9', 1990],
  ])('%s ⇄ %d', (amount, minor) => {
    expect(toMinorUnits(amount)).toBe(minor);
  });

  it('round-trips without floating point drift', () => {
    expect(fromMinorUnits(toMinorUnits('0.30'))).toBe('0.30');
    expect(fromMinorUnits(5)).toBe('0.05');
    expect(fromMinorUnits(149999)).toBe('1499.99');
  });
});

describe('StripeAdapter.verifySignature', () => {
  const secret = 'whsec_unit';
  const adapter = new StripeAdapter({ STRIPE_WEBHOOK_SECRET: secret, STRIPE_SECRET_KEY: 'sk' } as Env);
  const body = Buffer.from('{"id":"evt"}');
  const now = 1_800_000_000;
  const sig = (t: number, s = secret) => `t=${t},v1=${createHmac('sha256', s).update(`${t}.${body}`).digest('hex')}`;

  it('accepts a valid signature', () => {
    expect(() => adapter.verifySignature(body, sig(now), now)).not.toThrow();
  });
  it('accepts when one of several v1 signatures matches (secret rotation)', () => {
    expect(() => adapter.verifySignature(body, `${sig(now, 'old')},v1=${sig(now).split('v1=')[1]}`, now)).not.toThrow();
  });
  it('rejects wrong secret, stale timestamp, tampered body, missing header', () => {
    expect(() => adapter.verifySignature(body, sig(now, 'nope'), now)).toThrow(WebhookVerificationError);
    expect(() => adapter.verifySignature(body, sig(now - 301), now)).toThrow(WebhookVerificationError);
    expect(() => adapter.verifySignature(Buffer.from('{"id":"evil"}'), sig(now), now)).toThrow(WebhookVerificationError);
    expect(() => adapter.verifySignature(body, undefined, now)).toThrow(WebhookVerificationError);
  });
});
