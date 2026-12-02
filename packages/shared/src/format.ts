import type { CurrencyCode } from './enums';

const LOCALE_BY_CURRENCY: Record<CurrencyCode, string> = {
  ETB: 'en-ET',
  GBP: 'en-GB',
  EUR: 'en-IE',
  AED: 'en-AE',
  USD: 'en-US',
};

/**
 * Formats a decimal-string amount for display. Uses Number only for display,
 * never for arithmetic on money.
 */
export function formatMoney(amount: string, currency: CurrencyCode, opts: { compact?: boolean; locale?: string } = {}): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${currency} ${amount}`;
  try {
    return new Intl.NumberFormat(opts.locale ?? LOCALE_BY_CURRENCY[currency], {
      style: 'currency',
      currency,
      maximumFractionDigits: opts.compact ? 1 : 0,
      notation: opts.compact ? 'compact' : 'standard',
    }).format(value);
  } catch {
    // Hermes without full Intl data: fall back to a simple grouping.
    return `${currency} ${Math.round(value)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  }
}

export function formatArea(sqm: number | null | undefined, unit: 'sqm' | 'sqft' = 'sqm'): string | null {
  if (sqm == null) return null;
  return unit === 'sqft' ? `${Math.round(sqm * 10.7639).toLocaleString()} sqft` : `${Math.round(sqm).toLocaleString()} m²`;
}
