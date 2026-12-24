import { describe, expect, it } from 'vitest';
import { createTrial } from '@/lib/trials';
import type { Trial, TrialInput } from '@/lib/types';
import { annualCost, chargesUntil, computeRecap, recapText, recapYears } from '@/lib/recap';

const NOW = new Date('2026-12-20T10:00:00+05:30');
const t = (input: Partial<TrialInput>, extra: Partial<Trial> = {}): Trial => ({
  ...createTrial({ serviceName: 'X', renewalDate: '2026-01-01', source: 'manual', ...input } as TrialInput),
  ...extra,
});
const inr = (amount: number) => ({ amount, currency: 'INR' as const });

const trials = [
  t({ serviceName: 'Netflix', renewalDate: '2026-03-10', price: inr(199), frequency: 'monthly' }, { outcome: { kind: 'kept', at: '2026-03-12T10:00:00Z' } }),
  t({ serviceName: 'Spotify', renewalDate: '2026-06-01', price: inr(119), frequency: 'monthly' }, { decision: { choice: 'cancel', at: '2026-05-29T10:00:00Z' } }),
  t({ serviceName: 'ChatGPT', renewalDate: '2026-11-04', price: inr(399), frequency: 'monthly' }, { outcome: { kind: 'mistake', at: '2026-11-06T10:00:00Z' } }),
  t({ serviceName: 'Fitlife Gym', renewalDate: '2026-08-14', price: inr(2999), frequency: 'quarterly' }),
  t({ serviceName: 'Hotstar', renewalDate: '2026-12-28', price: { amount: 5, currency: 'USD', approxInr: 440 }, frequency: 'monthly' }),
  t({ serviceName: 'Old', renewalDate: '2025-05-01', price: inr(99), frequency: 'monthly' }, { decision: { choice: 'cancel', at: '2025-04-28T10:00:00Z' } }),
  t(
    { serviceName: 'Kindle Unlimited', renewalDate: '2026-02-01', price: inr(1499), frequency: 'yearly' },
    { decision: { choice: 'keep', at: '2026-01-29T10:00:00Z' }, usageTracking: true, usageDays: Array.from({ length: 30 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`) },
  ),
];

describe('yearly recap', () => {
  it('counts charges by frequency up to a date', () => {
    const until = new Date(2026, 11, 20);
    expect(chargesUntil('2026-03-10', 'monthly', until)).toBe(10);
    expect(chargesUntil('2026-08-14', 'quarterly', until)).toBe(2);
    expect(chargesUntil('2026-12-28', 'monthly', until)).toBe(0);
    expect(chargesUntil('2026-02-01', undefined, until)).toBe(1);
    expect(annualCost({ price: inr(119), frequency: 'monthly' })).toBe(1428);
    expect(annualCost({ price: inr(2999), frequency: 'quarterly' })).toBe(11996);
  });

  it('works out spent, kept, cancelled and money not wasted for the year so far', () => {
    const r = computeRecap(trials, 2026, NOW);
    expect(r.complete).toBe(false);
    expect(r.items.map((i) => [i.serviceName, i.status, i.spentInr, i.savedInr])).toEqual([
      ['Kindle Unlimited', 'kept', 1499, 0],
      ['Netflix', 'kept', 1990, 0],
      ['Spotify', 'cancelled', 0, 1428],
      ['Fitlife Gym', 'slipped', 5998, 0],
      ['ChatGPT', 'mistake', 399, 4389],
      ['Hotstar', 'upcoming', 0, 0],
    ]);
    expect(r.counts).toEqual({ kept: 2, cancelled: 1, mistake: 1, slipped: 1, upcoming: 1 });
    expect(r.spentInr).toBe(9886);
    expect(r.savedInr).toBe(5817);
    expect(r.wastedInr).toBe(6397);
    expect(r.biggestSave?.serviceName).toBe('ChatGPT');
    expect(r.decidedInTime).toBe(0.6);
    expect(r.items[0]).toMatchObject({ usageDays: 30, perDayUsedInr: 50 });
  });

  it('a decision made after renewal counts as slipped', () => {
    const late = t({ serviceName: 'Late', renewalDate: '2026-04-01', price: inr(100), frequency: 'monthly' }, { decision: { choice: 'keep', at: '2026-04-05T10:00:00Z' } });
    expect(computeRecap([late], 2026, NOW).items[0]!.status).toBe('slipped');
  });

  it('past years are complete; years list includes this year', () => {
    const r = computeRecap(trials, 2025, NOW);
    expect(r.complete).toBe(true);
    expect(r.items.map((i) => i.serviceName)).toEqual(['Old']);
    expect(r.savedInr).toBe(1188);
    expect(recapYears(trials, NOW)).toEqual([2026, 2025]);
    expect(recapYears([], NOW)).toEqual([2026]);
  });

  it('the copyable summary has totals and no service names by default', () => {
    const text = recapText(computeRecap(trials, 2026, NOW));
    expect(text).toBe(
      [
        'My 2026 subscriptions so far, tracked with Lapse:',
        '• ₹5,817 a year not spent by cancelling 2 subscriptions',
        '• 2 kept on purpose, ₹3,489 spent on them',
        '• 2 slipped through (₹6,397)',
        '• 60% of renewals decided in time',
      ].join('\n'),
    );
    expect(text).not.toMatch(/Netflix|ChatGPT|Gym/);
    expect(recapText(computeRecap(trials, 2026, NOW), true)).toContain('Biggest save: ChatGPT, ₹4,389 a year');
  });
});
