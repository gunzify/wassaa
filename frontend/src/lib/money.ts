/**
 * Pack prices are charged in naira (Paystack's settlement currency for this
 * account) but shown in the member's own currency. The API sends an
 * approximate display value alongside the exact naira amount; these helpers
 * keep the two consistent everywhere a price is rendered.
 *
 * International display pricing is deliberately simple: outside Nigeria the
 * price is always shown in USD at a capped ₦1,500 = $1. The naira amount is
 * still the exact amount Paystack charges.
 */
import type { CreditPack } from '../types';

/** Capped display rate for every non-Nigerian member. */
export const USD_NGN_RATE = 1500;

/** True only when the member's country is known and is not Nigeria. */
export function isInternationalPricing(countryCode?: string | null): boolean {
  const code = (countryCode || '').trim().toUpperCase();
  return code.length > 0 && code !== 'NG';
}

/**
 * Normalise a pack to the pricing the member should see. The API may still
 * return a local currency for older payloads, so the country is authoritative
 * here: Nigeria sees naira, everyone else sees USD at the capped rate.
 */
export function packForCountry(pack: CreditPack, countryCode?: string | null): CreditPack {
  if (!isInternationalPricing(countryCode)) {
    return { ...pack, displayCurrency: 'NGN', displayPrice: Number(pack.priceNgn || 0) };
  }
  const ngn = Number(pack.priceNgn || 0);
  return {
    ...pack,
    displayCurrency: 'USD',
    displayPrice: Number((ngn / USD_NGN_RATE).toFixed(2))
  };
}

/** Format an amount already expressed in major units (₦2,000, $6, GH₵45). */
export function formatMoney(amount: number, currency: string): string {
  const code = (currency || 'NGN').toUpperCase();
  const value = Number(amount) || 0;
  if (code === 'NGN') return `₦${Math.round(value).toLocaleString('en-NG')}`;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
      minimumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${code} ${Math.round(value).toLocaleString()}`;
  }
}

/**
 * Price to show for a pack. Falls back to naira when the API did not send a
 * display currency (offline first paint, older cached payload).
 */
export function packPriceLabel(pack: CreditPack, countryCode?: string | null): string {
  const priced = countryCode !== undefined ? packForCountry(pack, countryCode) : pack;
  if (priced.displayCurrency && priced.displayCurrency !== 'NGN' && priced.displayPrice != null) {
    return formatMoney(Number(priced.displayPrice), priced.displayCurrency);
  }
  return `₦${Number(priced.priceNgn || 0).toLocaleString('en-NG')}`;
}

/** The exact naira charge, shown next to an approximate foreign-currency price. */
export function packChargeNote(pack: CreditPack, countryCode?: string | null): string | null {
  if (countryCode !== undefined) {
    if (!isInternationalPricing(countryCode)) return null;
    return `Charged ₦${Number(pack.priceNgn || 0).toLocaleString('en-NG')} in naira`;
  }
  if (!pack.displayCurrency || pack.displayCurrency === 'NGN') return null;
  return `charged ₦${Number(pack.priceNgn || 0).toLocaleString('en-NG')}`;
}

/** Short, explicit notice for international members at the paywall/store. */
export function internationalPricingNote(countryCode?: string | null): string | null {
  if (!isInternationalPricing(countryCode)) return null;
  return 'Outside Nigeria: $1 = ₦1,500 (capped). Paystack charges the naira amount shown.';
}
