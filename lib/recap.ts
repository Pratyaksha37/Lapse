// Yearly recap: what renewed, what it cost, what was kept and
// cancelled, and the money not wasted. Computed on the device from the trial
// list; a trial belongs to the year its renewal date falls in.
import type { Frequency, Money, Trial } from './types';
import { addPeriod, fromISODate, type Period } from './parse/dates';
import { renewalEnd } from './reminders';

export type RecapStatus = 'kept' | 'cancelled' | 'mistake' | 'slipped' | 'upcoming';

export interface RecapItem {
  id: string;
  serviceName: string;
  renewalDate: string;
  status: RecapStatus;
  /** Approx INR charged in the year so far (kept, mistake and slipped trials). */
  spentInr: number;
  /** Approx INR a year not spent because it was cancelled. */
  savedInr: number;
  usageDays?: number;
  /** Approx INR per day used, for kept trials with usage counts. */
  perDayUsedInr?: number;
}

export interface Recap {
  year: number;
  /** Whole year is over, or this is the year so far. */
  complete: boolean;
  items: RecapItem[];
  counts: Record<RecapStatus, number>;
  spentInr: number;
  savedInr: number;
  /** Charges taken by mistake (mistake + slipped), in approx INR. */
  wastedInr: number;
  biggestSave?: RecapItem;
  /** Share of renewals decided in time, 0–1, or undefined if none renewed. */
  decidedInTime?: number;
}

const PERIOD: Record<Frequency, Period> = {
  weekly: { n: 7, unit: 'day' },
  monthly: { n: 1, unit: 'month' },
  quarterly: { n: 3, unit: 'month' },
  yearly: { n: 1, unit: 'year' },
};
const PER_YEAR: Record<Frequency, number> = { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 };

export function inr(m: Money | undefined): number {
  if (!m) return 0;
  return m.currency === 'INR' ? m.amount : (m.approxInr ?? 0);
}

/** Charges from the first renewal up to `until` (inclusive). Unknown frequency counts the first charge only. */
export function chargesUntil(renewalDate: string, frequency: Frequency | undefined, until: Date): number {
  let d = fromISODate(renewalDate, 12);
  if (d > until) return 0;
  if (!frequency) return 1;
  let n = 0;
  for (; d <= until && n < 1000; n++) d = addPeriod(d, PERIOD[frequency]);
  return n;
}

export function annualCost(t: Pick<Trial, 'price' | 'frequency'>): number {
  return inr(t.price) * (t.frequency ? PER_YEAR[t.frequency] : 1);
}

export function statusOf(t: Trial, now: Date): RecapStatus {
  if (t.outcome) return t.outcome.kind;
  const renewed = now.getTime() > renewalEnd(t.renewalDate).getTime();
  const decidedInTime = t.decision && Date.parse(t.decision.at) <= renewalEnd(t.renewalDate).getTime();
  if (decidedInTime) return t.decision!.choice === 'keep' ? 'kept' : 'cancelled';
  return renewed ? 'slipped' : 'upcoming';
}

export function recapYears(trials: Trial[], now: Date = new Date()): number[] {
  const years = new Set(trials.map((t) => Number(t.renewalDate.slice(0, 4))));
  years.add(now.getFullYear());
  return [...years].sort((a, b) => b - a);
}

export function computeRecap(trials: Trial[], year: number, now: Date = new Date()): Recap {
  const yearEnd = new Date(year, 11, 31, 23, 59, 59);
  const until = now < yearEnd ? now : yearEnd;
  const items: RecapItem[] = [];

  for (const t of trials) {
    if (Number(t.renewalDate.slice(0, 4)) !== year) continue;
    const status = statusOf(t, now);
    let spentInr = 0;
    let savedInr = 0;
    if (status === 'kept' || status === 'slipped') spentInr = inr(t.price) * chargesUntil(t.renewalDate, t.frequency, until);
    // Charged once by mistake, then cancelled: one charge spent, the rest of the year saved.
    if (status === 'mistake') {
      spentInr = inr(t.price) * Math.min(1, chargesUntil(t.renewalDate, t.frequency, until));
      savedInr = Math.max(0, annualCost(t) - spentInr);
    }
    if (status === 'cancelled') savedInr = annualCost(t);
    const usageDays = t.usageTracking ? (t.usageDays?.length ?? 0) : undefined;
    items.push({
      id: t.id,
      serviceName: t.serviceName,
      renewalDate: t.renewalDate,
      status,
      spentInr: Math.round(spentInr),
      savedInr: Math.round(savedInr),
      usageDays,
      perDayUsedInr: status === 'kept' && usageDays && spentInr ? Math.round(spentInr / usageDays) : undefined,
    });
  }

  items.sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
  const counts: Record<RecapStatus, number> = { kept: 0, cancelled: 0, mistake: 0, slipped: 0, upcoming: 0 };
  for (const i of items) counts[i.status]++;
  const sum = (f: (i: RecapItem) => number) => items.reduce((s, i) => s + f(i), 0);
  const renewedCount = counts.kept + counts.cancelled + counts.mistake + counts.slipped;
  const biggestSave = items.filter((i) => i.savedInr > 0).sort((a, b) => b.savedInr - a.savedInr)[0];

  return {
    year,
    complete: now > yearEnd,
    items,
    counts,
    spentInr: sum((i) => i.spentInr),
    savedInr: sum((i) => i.savedInr),
    wastedInr: sum((i) => (i.status === 'mistake' || i.status === 'slipped' ? i.spentInr : 0)),
    biggestSave,
    decidedInTime: renewedCount ? (counts.kept + counts.cancelled) / renewedCount : undefined,
  };
}

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Plain-text summary the user can copy. Service names are included only if asked. */
export function recapText(r: Recap, withNames = false): string {
  const lines = [`My ${r.year} subscriptions${r.complete ? '' : ' so far'}, tracked with Lapse:`];
  lines.push(`• ${rupees(r.savedInr)} a year not spent by cancelling ${r.counts.cancelled + r.counts.mistake} subscription${r.counts.cancelled + r.counts.mistake === 1 ? '' : 's'}`);
  lines.push(`• ${r.counts.kept} kept on purpose, ${rupees(r.spentInr - r.wastedInr)} spent on them`);
  if (r.counts.slipped + r.counts.mistake) lines.push(`• ${r.counts.slipped + r.counts.mistake} slipped through (${rupees(r.wastedInr)})`);
  if (r.decidedInTime !== undefined) lines.push(`• ${Math.round(r.decidedInTime * 100)}% of renewals decided in time`);
  if (withNames && r.biggestSave) lines.push(`• Biggest save: ${r.biggestSave.serviceName}, ${rupees(r.biggestSave.savedInr)} a year`);
  return lines.join('\n');
}
