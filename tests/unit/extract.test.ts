import { describe, expect, it } from 'vitest';
import { detect } from '@/lib/detect';
import { findAllMoney, formatMoney, formatMoneyWithInr, parseMoney } from '@/lib/parse/money';
import { addPeriod, daysUntil, parseDate, parseFrequency, parseTrialLength, toISODate } from '@/lib/parse/dates';
import type { ExtractedTerms } from '@/lib/types';
import { CASES, loadFixture, NOW } from './helpers/fixture';

describe('amount parsing (₹, Rs., INR, Indian digit grouping)', () => {
  it.each([
    ['₹399', 399, 'INR'],
    ['₹ 1,00,000', 100000, 'INR'],
    ['Rs. 5,000', 5000, 'INR'],
    ['Rs 149', 149, 'INR'],
    ['INR 999.00', 999, 'INR'],
    ['499 rupees', 499, 'INR'],
    ['₹129.50/month', 129.5, 'INR'],
    ['$10.00 per month', 10, 'USD'],
    ['US$ 20', 20, 'USD'],
    ['12 USD', 12, 'USD'],
  ] as const)('%s → %d %s', (text, amount, currency) => {
    expect(parseMoney(text)).toMatchObject({ amount, currency });
  });

  it('adds an approximate INR value for USD', () => {
    const m = parseMoney('$10')!;
    expect(m.approxInr).toBeGreaterThan(500);
    expect(formatMoneyWithInr(m)).toMatch(/^\$10 \(approx\. ₹[\d,]+\)$/);
  });

  it('formats INR with Indian grouping', () => {
    expect(formatMoney({ amount: 100000, currency: 'INR' })).toBe('₹1,00,000');
    expect(formatMoney({ amount: 399, currency: 'INR' })).toBe('₹399');
    expect(formatMoney({ amount: 129.5, currency: 'INR' })).toBe('₹129.50');
  });

  it('finds every amount in order', () => {
    expect(findAllMoney('₹0 today, then ₹399/month').map((m) => m.money.amount)).toEqual([0, 399]);
  });
});

describe('date, trial length and frequency parsing', () => {
  it.each([
    ['31 Dec 2031', '2031-12-31'],
    ['December 27, 2026', '2026-12-27'],
    ['20/01/2027', '2027-01-20'],
    ['Nov 4', '2027-11-04'],
    ['2031', '2031-12-31'],
  ])('%s → %s', (text, iso) => {
    expect(parseDate(text, NOW)).toBe(iso);
  });

  it.each([
    ['Free for 12 months', 12, 'month'],
    ['7-day free trial', 7, 'day'],
    ['14 day trial', 14, 'day'],
    ['Free trial for 1 month', 1, 'month'],
    ['first month free', 1, 'month'],
    ['a year free', 1, 'year'],
    ['7 दिन मुफ़्त ट्रायल', 7, 'day'],
    ['3 महीने मुफ्त', 3, 'month'],
  ] as const)('%s → %d %s', (text, n, unit) => {
    expect(parseTrialLength(text)).toEqual({ n, unit });
  });

  it('adds calendar months, not 30-day blocks', () => {
    expect(toISODate(addPeriod(NOW, { n: 12, unit: 'month' }))).toBe('2027-12-20');
    expect(toISODate(addPeriod(new Date(2026, 0, 31), { n: 1, unit: 'month' }))).toBe('2026-03-03');
  });

  it('counts days until a date', () => {
    expect(daysUntil('2026-12-27', NOW)).toBe(7);
    expect(daysUntil('2026-12-19', NOW)).toBe(-1);
  });

  it.each([
    ['₹399/month', 'monthly'],
    ['Monthly', 'monthly'],
    ['per year', 'yearly'],
    ['Billed annually', 'yearly'],
    ['Quarterly', 'quarterly'],
    ['₹199 प्रति माह', 'monthly'],
    ['As presented', undefined],
  ])('%s → %s', (text, freq) => {
    expect(parseFrequency(text)).toBe(freq);
  });
});

const EXPECTED: Record<string, ExtractedTerms> = {
  'razorpay-subscription.html': {
    serviceName: 'StreamPlus',
    trialDays: 7,
    renewalDate: '2026-12-27',
    priceAfter: { amount: 149, currency: 'INR' },
    frequency: 'monthly',
    mandateMax: { amount: 2000, currency: 'INR' },
    mandateValidUntil: '2031-12-31',
    isMandate: true,
    autoRenews: true,
  },
  'razorpay-chatgpt.html': {
    serviceName: 'OpenAI',
    trialDays: 365,
    renewalDate: '2027-12-20',
    priceAfter: { amount: 399, currency: 'INR' },
    frequency: 'monthly',
    mandateMax: { amount: 399, currency: 'INR' },
    mandateValidUntil: '2035-12-20',
    isMandate: true,
    autoRenews: true,
    cancelEndsFreePeriod: true,
  },
  'stripe-trial-usd.html': {
    serviceName: 'Notely Pro',
    trialDays: 7,
    renewalDate: '2026-12-27',
    priceAfter: { amount: 10, currency: 'USD', approxInr: 880 },
    frequency: 'monthly',
    autoRenews: true,
  },
  'stripe-collapsed.html': {
    serviceName: 'Lumen Pro',
    trialDays: 14,
    renewalDate: '2027-01-03',
  },
  'cashfree-mandate.html': {
    serviceName: 'FitLife',
    trialDays: 31,
    renewalDate: '2027-01-20',
    priceAfter: { amount: 999, currency: 'INR' },
    frequency: 'quarterly',
    mandateMax: { amount: 5000, currency: 'INR' },
    mandateValidUntil: '2030-03-15',
    isMandate: true,
    autoRenews: true,
  },
  'phonepe-autopay.html': {
    serviceName: 'MusicBox',
    trialDays: 31,
    renewalDate: '2027-01-20',
    priceAfter: { amount: 119, currency: 'INR' },
    frequency: 'monthly',
    mandateMax: { amount: 15000, currency: 'INR' },
    mandateValidUntil: '2028-12-20',
    isMandate: true,
    autoRenews: true,
  },
  'googleplay-trial.html': {
    serviceName: 'Tunewave Premium',
    trialDays: 31,
    renewalDate: '2027-01-20',
    priceAfter: { amount: 129, currency: 'INR' },
    frequency: 'monthly',
    autoRenews: true,
  },
  'text-hindi.html': {
    serviceName: 'PadhoPlus',
    trialDays: 7,
    renewalDate: '2026-12-27',
    priceAfter: { amount: 199, currency: 'INR' },
    frequency: 'monthly',
    mandateMax: { amount: 500, currency: 'INR' },
    isMandate: true,
    autoRenews: true,
  },
};

describe('extraction from saved checkout pages', () => {
  it.each(Object.entries(EXPECTED))('%s', (file, expected) => {
    const url = CASES.find((c) => c.file === file)!.url;
    const d = detect(loadFixture(file, url), url, { now: NOW });
    expect(d.terms).toEqual(expected);
  });

  it('flags loan mandates that cannot be revoked from a UPI app', async () => {
    const { loadHtml } = await import('./helpers/fixture');
    const doc = loadHtml(
      '<body><h1>QuickLoan</h1><p>Set up UPI AutoPay mandate for your EMI repayment. Max amount ₹12,000</p></body>',
      'https://checkout.razorpay.com/v1/x',
    );
    expect(detect(doc, doc.URL, { now: NOW }).terms.nonRevocable).toBe(true);
  });
});
