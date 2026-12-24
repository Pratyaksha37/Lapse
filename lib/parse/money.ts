import type { Currency, Money } from '@/lib/types';

/**
 * Approximate USD→INR rate used only to show an estimate when a page prices in
 * USD but bills in INR. Always labelled "approx." in the UI.
 */
export const USD_TO_INR = 88;

const NUM = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;
// Currency before the number (₹399, Rs. 1,299, INR 999.00, $10, US$10, USD 10)
// or after it (399 ₹, 399 INR, 399 rupees, 399 रुपये, 10 USD).
const MONEY_RE = new RegExp(
  String.raw`(₹|\brs\.?|\binr|us\$|\$|\busd)\s?${NUM}|${NUM}\s?(₹|inr\b|rupees?\b|रुपये|रुपए|usd\b)`,
  'gi',
);

function currencyOf(symbol: string): Currency {
  const s = symbol.toLowerCase();
  return s.includes('$') || s === 'usd' ? 'USD' : 'INR';
}

/** Parses "1,00,000.50" (Indian grouping) or "100,000.50" into a number. */
export function parseNumber(raw: string): number {
  return Number(raw.replace(/,/g, ''));
}

export function makeMoney(amount: number, currency: Currency): Money {
  const m: Money = { amount, currency };
  if (currency !== 'INR') m.approxInr = Math.round(amount * USD_TO_INR);
  return m;
}

export interface MoneyMatch {
  money: Money;
  index: number;
  end: number;
}

export function findAllMoney(text: string): MoneyMatch[] {
  const out: MoneyMatch[] = [];
  for (const m of text.matchAll(MONEY_RE)) {
    const symbol = m[1] ?? m[4] ?? '';
    const raw = m[2] ?? m[3] ?? '';
    const amount = parseNumber(raw);
    if (!Number.isFinite(amount)) continue;
    out.push({ money: makeMoney(amount, currencyOf(symbol)), index: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

/** First amount of money in the text, if any. */
export function parseMoney(text: string | undefined): Money | undefined {
  if (!text) return undefined;
  return findAllMoney(text)[0]?.money;
}

/** "₹2,000" with Indian digit grouping, or "$10" for USD. */
export function formatMoney(m: Money): string {
  if (m.currency === 'INR') {
    const hasPaise = Math.round(m.amount * 100) % 100 !== 0;
    return `₹${m.amount.toLocaleString('en-IN', { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits: 2 })}`;
  }
  const hasCents = Math.round(m.amount * 100) % 100 !== 0;
  return `$${m.amount.toLocaleString('en-US', { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Formats money, adding an approximate INR value for foreign currencies. */
export function formatMoneyWithInr(m: Money): string {
  if (m.currency === 'INR' || m.approxInr === undefined) return formatMoney(m);
  return `${formatMoney(m)} (approx. ${formatMoney({ amount: m.approxInr, currency: 'INR' })})`;
}
