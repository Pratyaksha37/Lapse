// chrome.storage.local wrapper. The service worker is the only writer for
// trials; the popup and guide page read directly and write via messages.
import type { Settings, Trial, TrialInput } from './types';
import { createTrial, isSameTrial } from './trials';

const TRIALS = 'trials';
const SETTINGS = 'settings';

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
export async function addTrial(input: TrialInput, now = new Date()): Promise<{ trial: Trial; duplicate: boolean }> {
  const trials = await getTrials();
  const existing = trials.find((t) => isSameTrial(t, input));
  if (existing) return { trial: existing, duplicate: true };
  const trial = createTrial(input, now);
  await setTrials([...trials, trial]);
  return { trial, duplicate: false };
}

export async function updateTrial(id: string, patch: Partial<Trial>, now = new Date()): Promise<Trial | undefined> {
  const trials = await getTrials();
  const i = trials.findIndex((t) => t.id === id);
  if (i < 0) return undefined;
  const next: Trial = { ...trials[i]!, ...patch, id, updatedAt: now.toISOString() };
  trials[i] = next;
  await setTrials(trials);
  return next;
}

export async function deleteTrial(id: string): Promise<void> {
  await setTrials((await getTrials()).filter((t) => t.id !== id));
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
