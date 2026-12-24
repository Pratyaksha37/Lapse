import { afterEach, describe, expect, it } from 'vitest';
import type { Trial } from '@/lib/types';
import {
  alarmName,
  nextReminder,
  parseAlarmName,
  planAlarms,
  promptText,
  promptTime,
  trialIdFromNotification,
  notificationId,
} from '@/lib/reminders';

const trial = (over: Partial<Trial> = {}): Trial => ({
  id: 't1',
  serviceName: 'ChatGPT Go',
  renewalDate: '2027-11-04',
  price: { amount: 399, currency: 'INR' },
  frequency: 'monthly',
  source: 'manual',
  createdAt: '2026-11-04T10:00:00.000Z',
  updatedAt: '2026-11-04T10:00:00.000Z',
  reminders: {},
  ...over,
});

const ist = (s: string) => new Date(`${s}+05:30`);

describe('decision prompt timing', () => {
  it('first prompt is 3 days before renewal at 7 PM local time', () => {
    expect(promptTime('2027-11-04', 3)).toEqual(ist('2027-11-01T19:00:00'));
    const next = nextReminder(trial(), ist('2027-06-01T09:00:00'))!;
    expect(next).toEqual({ kind: 'first', at: ist('2027-11-01T19:00:00').getTime(), missed: false });
  });

  it('final prompt is 1 day before, only if the first went unanswered', () => {
    const t = trial({ reminders: { first: ist('2027-11-01T19:00:00').toISOString() } });
    expect(nextReminder(t, ist('2027-11-01T19:01:00'))).toEqual({
      kind: 'final',
      at: ist('2027-11-03T19:00:00').getTime(),
      missed: false,
    });
    expect(nextReminder({ ...t, decision: { choice: 'keep', at: '' } }, ist('2027-11-01T19:01:00'))).toBeUndefined();
    expect(nextReminder({ ...t, decision: { choice: 'cancel', at: '' } }, ist('2027-11-01T19:01:00'))).toBeUndefined();
  });

  it('no more than two prompts per trial', () => {
    const t = trial({ reminders: { first: ist('2027-11-01T19:00:00').toISOString(), final: ist('2027-11-03T19:00:00').toISOString() } });
    expect(nextReminder(t, ist('2027-11-03T19:01:00'))).toBeUndefined();
  });

  it('a trial added with less than 3 days left is prompted now, without a same-day follow-up', () => {
    const now = ist('2027-11-03T10:00:00');
    const t = trial({ createdAt: now.toISOString() });
    expect(nextReminder(t, now)).toEqual({ kind: 'first', at: now.getTime(), missed: false });
    // First shown at 10:00 the day before; final at 19:00 is too close, so skipped.
    expect(nextReminder({ ...t, reminders: { first: now.toISOString() } }, now)).toBeUndefined();
  });

  it('flags a reminder missed while the browser was closed, and still shows it', () => {
    const next = nextReminder(trial(), ist('2027-11-02T08:30:00'))!;
    expect(next.kind).toBe('first');
    expect(next.missed).toBe(true);
    expect(next.at).toBe(ist('2027-11-02T08:30:00').getTime());
  });

  it('stops after the renewal day', () => {
    expect(nextReminder(trial(), ist('2027-11-05T00:01:00'))).toBeUndefined();
    expect(nextReminder(trial(), ist('2027-11-04T09:00:00'))?.kind).toBe('first');
  });

  describe('time zones and daylight saving', () => {
    const original = process.env.TZ;
    afterEach(() => {
      process.env.TZ = original;
    });

    it('keeps 7 PM local across a DST change', () => {
      process.env.TZ = 'Europe/London';
      // Clocks go forward on 28 Mar 2027; prompt on 27 Mar (GMT) and 29 Mar (BST).
      const first = promptTime('2027-03-30', 3);
      const final = promptTime('2027-03-30', 1);
      expect(first.getHours()).toBe(19);
      expect(final.getHours()).toBe(19);
      expect(first.toISOString()).toBe('2027-03-27T19:00:00.000Z');
      expect(final.toISOString()).toBe('2027-03-29T18:00:00.000Z');
    });

    it('uses the current time zone after travel', () => {
      process.env.TZ = 'America/New_York';
      expect(promptTime('2027-11-04', 3).toISOString()).toBe('2027-11-01T23:00:00.000Z');
    });
  });
});

describe('alarms and prompt wording', () => {
  it('plans one alarm per undecided trial', () => {
    const plan = planAlarms(
      [trial(), trial({ id: 't2', decision: { choice: 'keep', at: '' } }), trial({ id: 't3', renewalDate: '2020-01-01' })],
      ist('2027-06-01T09:00:00'),
    );
    expect(plan).toEqual([{ name: 'lapse:first:t1', when: ist('2027-11-01T19:00:00').getTime() }]);
  });

  it('round-trips alarm and notification ids', () => {
    expect(parseAlarmName(alarmName('final', 'abc-1'))).toEqual({ kind: 'final', id: 'abc-1' });
    expect(parseAlarmName('other:thing')).toBeUndefined();
    expect(trialIdFromNotification(notificationId('abc-1'))).toBe('abc-1');
  });

  it('uses neutral wording with the price', () => {
    expect(promptText(trial(), ist('2027-11-01T19:00:00'))).toEqual({
      title: 'Your ChatGPT Go trial ends 4 Nov',
      message: 'Keep it for ₹399 a month?',
      context: 'Renews in 3 days',
    });
    expect(promptText(trial({ price: undefined }), ist('2027-11-03T19:00:00'), true)).toEqual({
      title: 'Your ChatGPT Go trial ends 4 Nov',
      message: 'Keep it, or cancel before it renews?',
      context: 'Missed reminder · renews tomorrow',
    });
  });
});
