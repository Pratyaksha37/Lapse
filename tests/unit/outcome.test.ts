import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Trial } from '@/lib/types';
import { computeMetrics, metricsSummary } from '@/lib/metrics';
import { needsOutcome, sortTrials, suggestedOutcome } from '@/lib/trials';
import { addTrial, exportData, getTrials } from '@/lib/storage';
import { handleMessage } from '@/lib/handlers';

const ist = (s: string) => new Date(`${s}+05:30`);
const t = (over: Partial<Trial> = {}): Trial => ({
  id: Math.random().toString(36),
  serviceName: 'S',
  renewalDate: '2027-01-10',
  source: 'manual',
  createdAt: '',
  updatedAt: '',
  reminders: {},
  ...over,
});

beforeEach(() => fakeBrowser.reset());

describe('outcome marking', () => {
  it('asks only after the renewal day, until marked', () => {
    expect(needsOutcome(t(), ist('2027-01-10T20:00:00'))).toBe(false);
    expect(needsOutcome(t(), ist('2027-01-11T09:00:00'))).toBe(true);
    expect(needsOutcome(t({ outcome: { kind: 'kept', at: '' } }), ist('2027-01-11T09:00:00'))).toBe(false);
  });

  it('suggests the outcome the decision implies', () => {
    expect(suggestedOutcome(t({ decision: { choice: 'keep', at: '' } }))).toBe('kept');
    expect(suggestedOutcome(t({ decision: { choice: 'cancel', at: '' } }))).toBe('cancelled');
    expect(suggestedOutcome(t())).toBeUndefined();
  });

  it('records the outcome via the service worker', async () => {
    const { trial } = await addTrial({ serviceName: 'X', renewalDate: '2027-01-10', source: 'manual' });
    await handleMessage({ type: 'trial:outcome', id: trial.id, kind: 'mistake' });
    expect((await getTrials())[0]!.outcome).toMatchObject({ kind: 'mistake', at: expect.any(String) });
  });

  it('sorts finished trials last', () => {
    const sorted = sortTrials([
      t({ serviceName: 'done', renewalDate: '2026-01-01', outcome: { kind: 'kept', at: '' } }),
      t({ serviceName: 'decided', renewalDate: '2027-01-01', decision: { choice: 'keep', at: '' } }),
      t({ serviceName: 'open', renewalDate: '2027-06-01' }),
    ]);
    expect(sorted.map((x) => x.serviceName)).toEqual(['open', 'decided', 'done']);
  });
});

describe('on-device metrics', () => {
  const now = ist('2027-02-01T10:00:00');
  const trials: Trial[] = [
    t({ source: 'detected', editedFields: ['renewalDate'], price: { amount: 399, currency: 'INR' }, reminders: { first: ist('2027-01-07T19:00:00').toISOString() }, decision: { choice: 'cancel', at: ist('2027-01-08T09:00:00').toISOString() }, outcome: { kind: 'cancelled', at: '' } }),
    t({ source: 'detected', price: { amount: 10, currency: 'USD', approxInr: 880 }, reminders: { first: ist('2027-01-07T19:00:00').toISOString() }, decision: { choice: 'cancel', at: ist('2027-01-10T09:00:00').toISOString() } }),
    t({ reminders: { first: ist('2027-01-07T19:00:00').toISOString() }, outcome: { kind: 'mistake', at: '' } }),
    t({ decision: { choice: 'keep', at: ist('2027-01-05T09:00:00').toISOString() }, outcome: { kind: 'kept', at: '' } }),
    t({ renewalDate: '2027-06-01' }),
  ];

  it('computes renewal, prompt and outcome metrics', () => {
    expect(computeMetrics(trials, now)).toEqual({
      tracked: 5,
      detected: 2,
      manual: 3,
      fromStatement: 0,
      detectedEdited: 1,
      renewed: 4,
      renewedUndecided: 1,
      prompted: 3,
      answeredWithin48h: 1,
      outcomes: { kept: 1, cancelled: 1, mistake: 1 },
      savedPerPeriodInr: 1279,
    });
  });

  it('summarises outcomes for the popup', () => {
    expect(metricsSummary(computeMetrics(trials, now))).toBe('5 tracked · 1 kept · 1 cancelled · 1 charged by mistake');
  });

  it('is included in the export', async () => {
    await addTrial({ serviceName: 'X', renewalDate: '2027-01-10', source: 'manual' });
    expect((await exportData()).metrics.tracked).toBe(1);
  });
});
