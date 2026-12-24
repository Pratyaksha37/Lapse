// chrome.storage.local wrapper. The service worker is the only writer for
// trials; the popup and guide page read directly and write via messages.
import type { Settings, Trial, TrialInput } from './types';
import type { CancelReport } from './cancelMap';
import { createTrial, isSameTrial } from './trials';
import { recordVisit } from './usage';
import { computeMetrics, type Metrics } from './metrics';

const TRIALS = 'trials';
const SETTINGS = 'settings';

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs read-modify-write operations on the trial list one at a time, so an
 * alarm updating reminders cannot overwrite a trial added at the same moment.
 */
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

export async function getTrials(): Promise<Trial[]> {
  const res = await browser.storage.local.get(TRIALS);
  return (res[TRIALS] as Trial[] | undefined) ?? [];
}

export async function setTrials(trials: Trial[]): Promise<void> {
  await browser.storage.local.set({ [TRIALS]: trials });
}

export async function getTrial(id: string): Promise<Trial | undefined> {
  return (await getTrials()).find((t) => t.id === id);
}

/** Adds a trial unless the same service and renewal date is already tracked. */
export function addTrial(input: TrialInput, now = new Date()): Promise<{ trial: Trial; duplicate: boolean }> {
  return locked(async () => {
  const trials = await getTrials();
  const existing = trials.find((t) => isSameTrial(t, input));
  if (existing) return { trial: existing, duplicate: true };
  const trial = createTrial(input, now);
  await setTrials([...trials, trial]);
  return { trial, duplicate: false };
  });
}

export function updateTrial(id: string, patch: Partial<Trial>, now = new Date()): Promise<Trial | undefined> {
  return locked(async () => {
  const trials = await getTrials();
  const i = trials.findIndex((t) => t.id === id);
  if (i < 0) return undefined;
  const next: Trial = { ...trials[i]!, ...patch, id, updatedAt: now.toISOString() };
  trials[i] = next;
  await setTrials(trials);
  return next;
  });
}

export function deleteTrial(id: string): Promise<void> {
  return locked(async () => setTrials((await getTrials()).filter((t) => t.id !== id)));
}

export async function getSettings(): Promise<Settings> {
  const res = await browser.storage.local.get(SETTINGS);
  return (res[SETTINGS] as Settings | undefined) ?? {};
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await browser.storage.local.set({ [SETTINGS]: next });
  return next;
}

/** Merges imported trials, skipping ones already tracked (same service and date). */
export function importTrials(incoming: Trial[]): Promise<{ added: number; skipped: number }> {
  return locked(async () => {
  const trials = await getTrials();
  let added = 0;
  for (const t of incoming) {
    if (trials.some((x) => x.id === t.id || isSameTrial(x, t))) continue;
    trials.push(t);
    added++;
  }
  await setTrials(trials);
  return { added, skipped: incoming.length - added };
  });
}

/** Everything Lapse stores, for "Export my data". */
export async function exportData(): Promise<{
  app: 'lapse';
  version: 1;
  exportedAt: string;
  trials: Trial[];
  settings: Settings;
  metrics: Metrics;
}> {
  const trials = await getTrials();
  return {
    app: 'lapse',
    version: 1,
    exportedAt: new Date().toISOString(),
    trials,
    settings: await getSettings(),
    metrics: computeMetrics(trials),
  };
}

export function deleteAll(): Promise<void> {
  return locked(async () => {
    await browser.storage.local.clear();
    await browser.storage.session.clear();
  });
}

/** Records today's visit to `host` on every trial counting that domain. */
export function recordUsage(host: string, now = new Date()): Promise<number> {
  return locked(async () => {
    const trials = await getTrials();
    let changed = 0;
    for (const t of trials) {
      const days = recordVisit(t, host, now);
      if (days) {
        t.usageDays = days;
        changed++;
      }
    }
    if (changed) await setTrials(trials);
    return changed;
  });
}

const OUTBOX = 'cancelMapOutbox';

/** Opted-in cancel reports waiting on the device. */
export async function getOutbox(): Promise<CancelReport[]> {
  return ((await browser.storage.local.get(OUTBOX))[OUTBOX] as CancelReport[] | undefined) ?? [];
}

export function setOutbox(reports: CancelReport[]): Promise<void> {
  return locked(() => browser.storage.local.set({ [OUTBOX]: reports }));
}
