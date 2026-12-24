// Decision prompt timing. Pure functions; the service worker turns the
// plan into chrome.alarms (MV3 workers sleep, so ordinary timers would not fire).
//
// One decision, not a stream of reminders: a prompt 3 days before renewal, and a
// final one 1 day before only if the first went unanswered. Prompts land at
// 7 PM local time. Renewal dates are calendar dates; reminder instants are
// computed in local time, so time-zone and daylight-saving changes are handled
// by the platform's Date, and alarms are stored as UTC epoch milliseconds.
import type { Trial } from './types';
import { daysUntil, formatDate, fromISODate, toISODate } from './parse/dates';
import { priceText } from './explain';
import { usageLine } from './usage';

export const PROMPT_HOUR = 19;
export const FIRST_DAYS_BEFORE = 3;
export const FINAL_DAYS_BEFORE = 1;
/** Skip the final prompt if the first was shown less than this long before it. */
export const MIN_GAP_MS = 12 * 60 * 60 * 1000;
/** A reminder this late counts as missed (the browser was probably closed). */
export const MISSED_AFTER_MS = 5 * 60 * 1000;

export type ReminderKind = 'first' | 'final';

export interface NextReminder {
  kind: ReminderKind;
  /** When to show it (epoch ms). Never earlier than `now`. */
  at: number;
  /** It was due while the browser was closed. */
  missed: boolean;
}

/** 7 PM local time, `daysBefore` days before the renewal date. */
export function promptTime(renewalDate: string, daysBefore: number, hour = PROMPT_HOUR): Date {
  const d = fromISODate(renewalDate, hour);
  d.setDate(d.getDate() - daysBefore);
  return d;
}

/** End of the renewal day, local time: after this, the charge has happened. */
export function renewalEnd(renewalDate: string): Date {
  const d = fromISODate(renewalDate, 23, 59);
  return d;
}

export function nextReminder(t: Trial, now: Date): NextReminder | undefined {
  if (t.decision) return undefined;
  const nowMs = now.getTime();
  if (nowMs > renewalEnd(t.renewalDate).getTime()) return undefined;
  const created = Date.parse(t.createdAt);

  if (!t.reminders.first) {
    const due = promptTime(t.renewalDate, FIRST_DAYS_BEFORE).getTime();
    return { kind: 'first', at: Math.max(due, nowMs), missed: nowMs - due > MISSED_AFTER_MS && created < due };
  }
  if (!t.reminders.final) {
    const due = promptTime(t.renewalDate, FINAL_DAYS_BEFORE).getTime();
    if (due - Date.parse(t.reminders.first) < MIN_GAP_MS) return undefined;
    return { kind: 'final', at: Math.max(due, nowMs), missed: nowMs - due > MISSED_AFTER_MS };
  }
  return undefined;
}

const PREFIX = 'lapse';

export function alarmName(kind: ReminderKind, id: string): string {
  return `${PREFIX}:${kind}:${id}`;
}

export function parseAlarmName(name: string): { kind: ReminderKind; id: string } | undefined {
  const m = name.match(/^lapse:(first|final):(.+)$/);
  return m ? { kind: m[1] as ReminderKind, id: m[2]! } : undefined;
}

export function isLapseAlarm(name: string): boolean {
  return name.startsWith(`${PREFIX}:`);
}

/** The alarms that should exist right now: at most one per undecided trial. */
export function planAlarms(trials: Trial[], now: Date): { name: string; when: number }[] {
  const out: { name: string; when: number }[] = [];
  for (const t of trials) {
    const next = nextReminder(t, now);
    if (next) out.push({ name: alarmName(next.kind, t.id), when: next.at });
  }
  return out;
}

export function notificationId(trialId: string): string {
  return `${PREFIX}:${trialId}`;
}

export function trialIdFromNotification(id: string): string | undefined {
  return id.startsWith(`${PREFIX}:`) ? id.slice(PREFIX.length + 1) : undefined;
}

function renewsIn(days: number): string {
  if (days <= 0) return 'Renews today';
  if (days === 1) return 'Renews tomorrow';
  return `Renews in ${days} days`;
}

/** Neutral wording: "Keep it for ₹399 a month?", never "Stop wasting money!". */
export function promptText(t: Trial, now: Date, missed = false): { title: string; message: string; context: string } {
  const ends = formatDate(t.renewalDate, true);
  const title = `Your ${t.serviceName} trial ends ${ends}`;
  const ask = t.price ? `Keep it for ${priceText(t.price, t.frequency)}?` : 'Keep it, or cancel before it renews?';
  const usage = usageLine(t);
  const message = usage ? `${usage} ${ask}` : ask;
  const when = renewsIn(daysUntil(t.renewalDate, now));
  return { title, message, context: missed ? `Missed reminder · ${when.toLowerCase()}` : when };
}

export interface EarlyCancelWarning {
  /** Days of free use left that cancelling now would throw away. */
  freeDaysLeft: number;
  /** When Lapse will ask instead (YYYY-MM-DD). */
  remindOn: string;
}

/**
 * When cancelling ends the free period immediately, cancelling before the
 * decision window throws away free time. Inside the window, cancelling is fine.
 */
export function earlyCancelWarning(t: Pick<Trial, 'cancelEndsFreePeriod' | 'renewalDate'>, now: Date): EarlyCancelWarning | undefined {
  if (!t.cancelEndsFreePeriod) return undefined;
  const days = daysUntil(t.renewalDate, now);
  if (days <= FIRST_DAYS_BEFORE) return undefined;
  return { freeDaysLeft: days, remindOn: toISODate(promptTime(t.renewalDate, FIRST_DAYS_BEFORE)) };
}
