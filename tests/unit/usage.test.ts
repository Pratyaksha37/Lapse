import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Trial } from '@/lib/types';
import { domainForTrial, domainsToCount, hostMatchesDomain, normaliseDomain, originsFor, recordVisit, usageLine } from '@/lib/usage';
import { promptText } from '@/lib/reminders';
import { addTrial, getTrials } from '@/lib/storage';
import { handleMessage } from '@/lib/handlers';

const ist = (s: string) => new Date(`${s}+05:30`);
const trial = (over: Partial<Trial> = {}): Trial => ({
  id: 't1',
  serviceName: 'ChatGPT Go',
  renewalDate: '2027-11-04',
  price: { amount: 399, currency: 'INR' },
  frequency: 'monthly',
  source: 'manual',
  createdAt: ist('2026-11-04T10:00:00').toISOString(),
  updatedAt: '',
  reminders: {},
  serviceDomain: 'chatgpt.com',
  usageTracking: true,
  ...over,
});

beforeEach(() => fakeBrowser.reset());

describe('usage counting rules', () => {
  it.each([
    ['chatgpt.com', 'chatgpt.com'],
    ['https://www.ChatGPT.com/c/123', 'chatgpt.com'],
    ['  spotify.com ', 'spotify.com'],
    ['localhost', undefined],
    ['not a domain!', undefined],
    ['', undefined],
  ])('normalises %j → %j', (input, out) => {
    expect(normaliseDomain(input)).toBe(out);
  });

  it('guesses the domain from the catalog, then the cancel link', () => {
    expect(domainForTrial({ serviceName: 'Spotify Premium' })).toBe('spotify.com');
    expect(domainForTrial({ serviceName: 'Canvaz', cancelUrl: 'https://www.canvaz.example/account' })).toBe('canvaz.example');
    expect(domainForTrial({ serviceName: 'Canvaz', serviceDomain: 'canvaz.app' })).toBe('canvaz.app');
  });

  it('requests only the service domain and its subdomains', () => {
    expect(originsFor('chatgpt.com')).toEqual(['https://chatgpt.com/*', 'https://*.chatgpt.com/*']);
  });

  it('matches the domain and subdomains only', () => {
    expect(hostMatchesDomain('chatgpt.com', 'chatgpt.com')).toBe(true);
    expect(hostMatchesDomain('www.chatgpt.com', 'chatgpt.com')).toBe(true);
    expect(hostMatchesDomain('auth.chatgpt.com', 'chatgpt.com')).toBe(true);
    expect(hostMatchesDomain('notchatgpt.com', 'chatgpt.com')).toBe(false);
  });

  it('counts each local day once, only during the trial and only when opted in', () => {
    const t = trial();
    expect(recordVisit(t, 'chatgpt.com', ist('2027-01-10T09:00:00'))).toEqual(['2027-01-10']);
    expect(recordVisit({ ...t, usageDays: ['2027-01-10'] }, 'chatgpt.com', ist('2027-01-10T22:00:00'))).toBeUndefined();
    expect(recordVisit({ ...t, usageDays: ['2027-01-10'] }, 'chatgpt.com', ist('2027-01-11T09:00:00'))).toEqual(['2027-01-10', '2027-01-11']);
    expect(recordVisit(t, 'example.com', ist('2027-01-10T09:00:00'))).toBeUndefined();
    expect(recordVisit({ ...t, usageTracking: false }, 'chatgpt.com', ist('2027-01-10T09:00:00'))).toBeUndefined();
    expect(recordVisit(t, 'chatgpt.com', ist('2027-11-05T09:00:00'))).toBeUndefined();
  });

  it('lists domains to count, dropping renewed or opted-out trials', () => {
    expect(
      domainsToCount(
        [trial(), trial({ id: 't2', usageTracking: false, serviceDomain: 'a.com' }), trial({ id: 't3', serviceDomain: 'old.com', renewalDate: '2020-01-01' })],
        ist('2027-01-10T09:00:00'),
      ),
    ).toEqual(['chatgpt.com']);
  });
});

describe('usage in the decision prompt', () => {
  it('adds "You used it on N days" to the prompt', () => {
    const days = Array.from({ length: 41 }, (_, i) => `2027-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`);
    expect(promptText(trial({ usageDays: days }), ist('2027-11-01T19:00:00')).message).toBe('You used it on 41 days. Keep it for ₹399 a month?');
    expect(usageLine(trial({ usageDays: ['2027-01-01'] }))).toBe('You used it on 1 day.');
    expect(usageLine(trial())).toBe('You have not used it since you started.');
    expect(usageLine(trial({ usageTracking: false }))).toBeUndefined();
    expect(promptText(trial({ usageTracking: false }), ist('2027-11-01T19:00:00')).message).toBe('Keep it for ₹399 a month?');
  });
});

describe('service worker messages', () => {
  it('enables counting with a valid domain and records visits from that site only', async () => {
    const { trial: t } = await addTrial({ serviceName: 'ChatGPT Go', renewalDate: '2099-01-01', source: 'manual' });
    expect(await handleMessage({ type: 'usage:enable', id: t.id, domain: 'not valid' })).toMatchObject({ errors: {} });
    await handleMessage({ type: 'usage:enable', id: t.id, domain: 'https://www.chatgpt.com/' });
    expect((await getTrials())[0]).toMatchObject({ serviceDomain: 'chatgpt.com', usageTracking: true });

    expect(await handleMessage({ type: 'usage:visit' }, 1, 'https://chatgpt.com/c/abc?q=secret')).toBe(1);
    expect(await handleMessage({ type: 'usage:visit' }, 1, 'https://chatgpt.com/other')).toBe(0);
    expect(await handleMessage({ type: 'usage:visit' }, 1, 'https://evil.example/')).toBe(0);
    const stored = (await getTrials())[0]!;
    expect(stored.usageDays).toHaveLength(1);
    // Only a date is stored: no URL, path or query.
    expect(JSON.stringify(stored)).not.toMatch(/secret|\/c\/abc/);

    await handleMessage({ type: 'usage:disable', id: t.id });
    expect(await handleMessage({ type: 'usage:visit' }, 1, 'https://chatgpt.com/')).toBe(0);
  });
});
