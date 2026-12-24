import { describe, expect, it } from 'vitest';
import type { Trial } from '@/lib/types';
import { escapeIcs, foldIcs, googleCalendarUrl, icsFileName, reminderEvents, toIcs } from '@/lib/calendar';

const ist = (s: string) => new Date(`${s}+05:30`);
const trial = (over: Partial<Trial> = {}): Trial => ({
  id: 't1',
  serviceName: 'ChatGPT Go',
  renewalDate: '2027-11-04',
  price: { amount: 399, currency: 'INR' },
  frequency: 'monthly',
  cancelUrl: 'https://chatgpt.com/#settings/Account',
  mandateMax: { amount: 399, currency: 'INR' },
  source: 'detected',
  createdAt: '',
  updatedAt: '',
  reminders: {},
  ...over,
});

describe('calendar backup', () => {
  it('makes events at the two decision moments, 7 PM local', () => {
    const [first, final] = reminderEvents(trial(), ist('2027-06-01T10:00:00'));
    expect(first).toMatchObject({ kind: 'first', title: 'Decide: keep ChatGPT Go?', start: ist('2027-11-01T19:00:00') });
    expect(final).toMatchObject({ kind: 'final', title: 'Last day to cancel ChatGPT Go', start: ist('2027-11-03T19:00:00') });
    expect(first!.end.getTime() - first!.start.getTime()).toBe(15 * 60_000);
    expect(first!.description).toContain('renews on 4 Nov 2027 for ₹399 a month');
    expect(first!.description).toContain('Cancel page: https://chatgpt.com/#settings/Account');
    expect(first!.description).toContain('revoke the AutoPay mandate');
  });

  it('leaves out reminders already past', () => {
    expect(reminderEvents(trial(), ist('2027-11-02T10:00:00')).map((e) => e.kind)).toEqual(['final']);
    expect(reminderEvents(trial(), ist('2027-11-04T10:00:00'))).toEqual([]);
  });

  it('writes a valid .ics with an alert per event, in UTC', () => {
    const ics = toIcs([trial(), trial({ id: 't2', serviceName: 'Kept', decision: { choice: 'keep', at: '' } })], ist('2027-06-01T10:00:00'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART:20271101T133000Z');
    expect(ics).toContain('DTEND:20271101T134500Z');
    expect(ics).toContain('UID:t1-first@lapse');
    expect(ics).not.toContain('Kept');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Unfolding restores the description.
    expect(ics.replace(/\r\n /g, '')).toContain('DESCRIPTION:Your ChatGPT Go trial renews on 4 Nov 2027 for ₹399 a month.\\n');
  });

  it('escapes and folds per RFC 5545', () => {
    expect(escapeIcs('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const long = 'DESCRIPTION:' + '₹'.repeat(60);
    const folded = foldIcs(long);
    expect(folded.split('\r\n ').join('')).toBe(long);
    for (const l of folded.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });

  it('builds a Google Calendar add-event link', () => {
    const url = new URL(googleCalendarUrl(trial(), 'first', ist('2027-06-01T10:00:00'))!);
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Decide: keep ChatGPT Go?');
    expect(url.searchParams.get('dates')).toBe('20271101T133000Z/20271101T134500Z');
    expect(googleCalendarUrl(trial(), 'first', ist('2027-12-01T10:00:00'))).toBeUndefined();
  });

  it('names the file after the service', () => {
    expect(icsFileName([trial()])).toBe('lapse-chatgpt-go.ics');
    expect(icsFileName([trial(), trial()])).toBe('lapse-trials.ics');
  });
});
