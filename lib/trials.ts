// Pure trial logic: validation, creation, deduplication, sorting.
import type { Detection, Trial, TrialInput } from './types';
import { isISODate } from './parse/dates';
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
    cancelEndsFreePeriod: t.cancelEndsFreePeriod ?? known?.cancelEndsFreePeriod,
    nonRevocable: t.nonRevocable,
    source: 'detected',
    sourceUrl: d.url,
  };
}

/** Trials by next renewal, soonest first; decided trials after undecided ones. */
export function sortTrials(trials: Trial[]): Trial[] {
  return [...trials].sort((a, b) => {
    const da = a.decision ? 1 : 0;
    const db = b.decision ? 1 : 0;
    if (da !== db) return da - db;
    return a.renewalDate.localeCompare(b.renewalDate) || a.serviceName.localeCompare(b.serviceName);
  });
}
