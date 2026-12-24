// Pure trial logic: validation, creation, deduplication, sorting.
import type { Detection, Outcome, Trial, TrialInput } from './types';
import { daysUntil, isISODate } from './parse/dates';
import { findService, guessCancelUrl } from './services';

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normaliseService(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Same trial detected twice (retry, two tabs): same service and renewal date. */
export function isSameTrial(a: Pick<Trial, 'serviceName' | 'renewalDate'>, b: Pick<Trial, 'serviceName' | 'renewalDate'>): boolean {
  return normaliseService(a.serviceName) === normaliseService(b.serviceName) && a.renewalDate === b.renewalDate;
}

export type ValidationErrors = Partial<Record<'serviceName' | 'renewalDate' | 'price' | 'cancelUrl', string>>;

export function validateInput(input: Partial<TrialInput>): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!input.serviceName?.trim()) errors.serviceName = 'Add the service name.';
  if (!isISODate(input.renewalDate)) errors.renewalDate = 'Pick the date it renews.';
  if (input.price && !(input.price.amount >= 0 && Number.isFinite(input.price.amount))) errors.price = 'Enter a valid price.';
  if (input.cancelUrl) {
    try {
      const u = new URL(input.cancelUrl);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
    } catch {
      errors.cancelUrl = 'Enter a full link starting with https://';
    }
  }
  return errors;
}

export function createTrial(input: TrialInput, now: Date = new Date()): Trial {
  const at = now.toISOString();
  const trial: Trial = {
    ...input,
    id: newId(),
    serviceName: input.serviceName.trim(),
    createdAt: at,
    updatedAt: at,
    reminders: {},
  };
  for (const k of Object.keys(trial) as (keyof Trial)[]) if (trial[k] === undefined) delete trial[k];
  return trial;
}

/** Pre-fills the "Track this trial" form from a detection. */
export function inputFromDetection(d: Detection): Partial<TrialInput> {
  const t = d.terms;
  const known = findService(t.serviceName);
  return {
    serviceName: t.serviceName,
    renewalDate: t.renewalDate,
    price: t.priceAfter,
    frequency: t.frequency,
    mandateMax: t.mandateMax,
    mandateValidUntil: t.mandateValidUntil,
    cancelUrl: guessCancelUrl(t.serviceName, d.provider),
    serviceDomain: known?.domain,
    cancelEndsFreePeriod: t.cancelEndsFreePeriod ?? known?.cancelEndsFreePeriod,
    nonRevocable: t.nonRevocable,
    source: 'detected',
    sourceUrl: d.url,
  };
}

/** Trials by next renewal, soonest first; decided after undecided, finished (outcome marked) last. */
export function sortTrials(trials: Trial[]): Trial[] {
  const rank = (t: Trial) => (t.outcome ? 2 : t.decision ? 1 : 0);
  return [...trials].sort((a, b) => {
    const da = rank(a);
    const db = rank(b);
    if (da !== db) return da - db;
    return a.renewalDate.localeCompare(b.renewalDate) || a.serviceName.localeCompare(b.serviceName);
  });
}

export interface RenewalLabel {
  text: string;
  tone: 'urgent' | 'soon' | 'later' | 'past';
  days: number;
}

/** "Renews today / tomorrow / in 12 days", with a tone for the days-left pill. */
export function renewalLabel(renewalDate: string, now: Date = new Date()): RenewalLabel {
  const days = daysUntil(renewalDate, now);
  if (days < 0) return { text: 'Renewed', tone: 'past', days };
  if (days === 0) return { text: 'Today', tone: 'urgent', days };
  if (days === 1) return { text: 'Tomorrow', tone: 'urgent', days };
  return { text: `${days} days left`, tone: days <= 3 ? 'urgent' : days <= 7 ? 'soon' : 'later', days };
}

/** Validates an exported JSON file before importing it. Returns the trials it can use. */
export function parseImport(data: unknown): Trial[] {
  const list = Array.isArray(data) ? data : (data as { trials?: unknown })?.trials;
  if (!Array.isArray(list)) throw new Error('This file is not a Lapse export.');
  return list.filter(
    (t): t is Trial =>
      !!t && typeof t === 'object' && typeof t.serviceName === 'string' && t.serviceName.trim() !== '' && isISODate(t.renewalDate),
  ).map((t) => ({ ...t, id: typeof t.id === 'string' ? t.id : newId(), reminders: t.reminders ?? {} }));
}

/** After the renewal day, ask what happened until the user marks it. */
export function needsOutcome(t: Trial, now: Date = new Date()): boolean {
  return !t.outcome && daysUntil(t.renewalDate, now) < 0;
}

/** The outcome the decision suggests, to pre-select. */
export function suggestedOutcome(t: Trial): Outcome | undefined {
  return t.decision?.choice === 'keep' ? 'kept' : t.decision?.choice === 'cancel' ? 'cancelled' : undefined;
}
