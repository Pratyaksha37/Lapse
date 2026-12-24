// Finds recurring debits in parsed transactions.
import type { Frequency } from '@/lib/types';
import { findService } from '@/lib/services';
import { addPeriod, toISODate, fromISODate, type Period } from '@/lib/parse/dates';
import { makeMoney } from '@/lib/parse/money';
import type { RecurringDebit, Transaction } from './types';

const MANDATE_RE = /autopay|\bnach\b|\bach\s?d|achdr|\bsi\d*\b|mandate|\becs\b|standing instruction|recurring|subscription/i;

const NOISE = new Set([
  'UPI', 'ACH', 'NACH', 'ECS', 'IMPS', 'NEFT', 'RTGS', 'POS', 'AUTOPAY', 'MANDATE', 'DR', 'CR', 'DEBIT', 'TO', 'BY',
  'TRANSFER', 'TRF', 'LTD', 'LLC', 'PVT', 'PRIVATE', 'LIMITED', 'INDIA', 'PAYMENT', 'PAYMENTS', 'REF', 'TXN', 'BANK',
  'SUBSCRIPTION', 'BILL', 'QTR', 'PREMIUM', 'POLICY', 'THE', 'AND', 'GOOGLEPLAY', 'ACHDR', 'INC', 'SI',
  // Month names change every debit ("RENT AUGUST", "RENT SEPT"): ignore them when grouping.
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'SEPT', 'OCT', 'NOV', 'DEC', 'JANUARY', 'FEBRUARY',
  'MARCH', 'APRIL', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
]);

/** "UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-6217…" → "NETFLIX". */
export function merchantKey(description: string): string {
  const tokens = description
    .toUpperCase()
    .replace(/[\w.]+@[\w.]+/g, ' ')
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 3 && !/\d/.test(t) && !NOISE.has(t));
  return tokens.slice(0, 2).join(' ');
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

const FREQS: { f: Frequency; min: number; max: number; p: Period }[] = [
  { f: 'weekly', min: 5, max: 9, p: { n: 7, unit: 'day' } },
  { f: 'monthly', min: 25, max: 35, p: { n: 1, unit: 'month' } },
  { f: 'quarterly', min: 80, max: 100, p: { n: 3, unit: 'month' } },
  { f: 'yearly', min: 350, max: 380, p: { n: 1, unit: 'year' } },
];

const dayDiff = (a: string, b: string) => Math.round((fromISODate(b).getTime() - fromISODate(a).getTime()) / 86_400_000);

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Next date on or after today, stepping from the last debit. */
function nextAfter(last: string, p: Period, now: Date): string {
  let d = addPeriod(fromISODate(last, 12), p);
  const today = toISODate(now);
  for (let i = 0; i < 520 && toISODate(d) < today; i++) d = addPeriod(d, p);
  return toISODate(d);
}

export function findRecurring(txns: Transaction[], now: Date = new Date()): RecurringDebit[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (t.type !== 'debit') continue;
    const key = merchantKey(t.description);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  const out: RecurringDebit[] = [];
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const known = findService(list.map((t) => t.description).join(' '));
    const mandate = list.some((t) => MANDATE_RE.test(t.description));
    const base = { key, name: known?.name ?? titleCase(key), mandate, cancelUrl: known?.cancelUrl };

    if (list.length >= 2) {
      const amounts = list.map((t) => t.amount);
      const med = median(amounts);
      const steady = amounts.every((a) => Math.abs(a - med) <= Math.max(5, med * 0.1));
      if (!steady) continue;
      const gaps = list.slice(1).map((t, i) => dayDiff(list[i]!.date, t.date));
      const freq = FREQS.find((f) => gaps.every((g) => g >= f.min && g <= f.max));
      if (!freq) continue;
      const last = list[list.length - 1]!;
      out.push({
        ...base,
        amount: makeMoney(last.amount, 'INR'),
        frequency: freq.f,
        dates: list.map((t) => t.date),
        nextDate: nextAfter(last.date, freq.p, now),
        confidence: list.length >= 3 ? 'high' : 'medium',
      });
    } else if (mandate) {
      const t = list[0]!;
      out.push({
        ...base,
        amount: makeMoney(t.amount, 'INR'),
        dates: [t.date],
        nextDate: nextAfter(t.date, { n: 1, unit: 'month' }, now),
        confidence: 'low',
      });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.confidence] - rank[b.confidence] || a.nextDate.localeCompare(b.nextDate));
}

/** The trial Lapse tracks for a recurring debit found in a statement. */
export function inputFromRecurring(r: RecurringDebit): import('@/lib/types').TrialInput {
  const input: import('@/lib/types').TrialInput = {
    serviceName: r.name,
    renewalDate: r.nextDate,
    price: r.amount,
    frequency: r.frequency,
    cancelUrl: r.cancelUrl,
    source: 'statement',
  };
  for (const k of Object.keys(input) as (keyof typeof input)[]) if (input[k] === undefined) delete input[k];
  return input;
}

/** Pre-select repeating auto-debits; leave one-offs and plain transfers (rent, SIPs) for the user to opt into. */
export function preselect(r: RecurringDebit): boolean {
  return r.confidence !== 'low' && (r.mandate || Boolean(r.cancelUrl));
}
