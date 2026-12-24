// Calendar backup: reminders that arrive even when the browser is
// closed. Either a Google Calendar "add event" link (the user's own Google
// session; Lapse never signs in) or an .ics file any calendar app can import.
import type { Trial } from './types';
import { FINAL_DAYS_BEFORE, FIRST_DAYS_BEFORE, promptTime, type ReminderKind } from './reminders';
import { formatDate } from './parse/dates';
import { priceText } from './explain';

const EVENT_MINUTES = 15;

export interface ReminderEvent {
  kind: ReminderKind;
  uid: string;
  start: Date;
  end: Date;
  title: string;
  description: string;
  url?: string;
}

/** The two decision moments, as calendar events. Past ones are left out. */
export function reminderEvents(t: Trial, now: Date = new Date()): ReminderEvent[] {
  const price = t.price ? priceText(t.price, t.frequency) : undefined;
  const lines = [
    `Your ${t.serviceName} trial renews on ${formatDate(t.renewalDate)}${price ? ` for ${price}` : ''}.`,
    'Decide whether to keep it before then.',
  ];
  if (t.cancelUrl) lines.push(`Cancel page: ${t.cancelUrl}`);
  if (t.mandateMax || t.mandateValidUntil) lines.push('If you cancel, also revoke the AutoPay mandate in your UPI app.');
  lines.push('Reminder from Lapse.');
  const description = lines.join('\n');

  const events: ReminderEvent[] = [];
  for (const [kind, days] of [
    ['first', FIRST_DAYS_BEFORE],
    ['final', FINAL_DAYS_BEFORE],
  ] as const) {
    const start = promptTime(t.renewalDate, days);
    if (start.getTime() <= now.getTime()) continue;
    events.push({
      kind,
      uid: `${t.id}-${kind}@lapse`,
      start,
      end: new Date(start.getTime() + EVENT_MINUTES * 60_000),
      title: kind === 'first' ? `Decide: keep ${t.serviceName}?` : `Last day to cancel ${t.serviceName}`,
      description,
      url: t.cancelUrl,
    });
  }
  return events;
}

/** 20271101T133000Z */
export function icsTime(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function escapeIcs(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds lines longer than 75 octets, as RFC 5545 requires. */
export function foldIcs(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

/** An .ics calendar with both reminders for each trial, each with an alert. */
export function toIcs(trials: Trial[], now: Date = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lapse//Trial reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const t of trials) {
    if (t.decision) continue;
    for (const e of reminderEvents(t, now)) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${e.uid}`,
        `DTSTAMP:${icsTime(now)}`,
        `DTSTART:${icsTime(e.start)}`,
        `DTEND:${icsTime(e.end)}`,
        `SUMMARY:${escapeIcs(e.title)}`,
        `DESCRIPTION:${escapeIcs(e.description)}`,
        ...(e.url ? [`URL:${e.url}`] : []),
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcs(e.title)}`,
        'TRIGGER:PT0M',
        'END:VALARM',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldIcs).join('\r\n') + '\r\n';
}

/** Google Calendar "add event" link for one reminder (the first by default). */
export function googleCalendarUrl(t: Trial, kind: ReminderKind = 'first', now: Date = new Date()): string | undefined {
  const e = reminderEvents(t, now).find((x) => x.kind === kind) ?? reminderEvents(t, now)[0];
  if (!e) return undefined;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${icsTime(e.start)}/${icsTime(e.end)}`,
    details: e.description,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function icsFileName(trials: Trial[]): string {
  const name = trials.length === 1 ? trials[0]!.serviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'trials';
  return `lapse-${name || 'trial'}.ics`;
}

/** Starts a download of an .ics file from any page (popup, guide or checkout). */
export function downloadIcs(trials: Trial[], doc: Document = document): void {
  const blob = new Blob([toIcs(trials)], { type: 'text/calendar;charset=utf-8' });
  const a = doc.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = icsFileName(trials);
  a.style.display = 'none';
  (doc.body ?? doc.documentElement).append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
