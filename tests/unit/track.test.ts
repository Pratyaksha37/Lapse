import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { detect } from '@/lib/detect';
import { inputFromDetection, isSameTrial, validateInput } from '@/lib/trials';
import { addTrial, getTrials } from '@/lib/storage';
import { handleMessage } from '@/lib/handlers';
import { mountBanner } from '@/entrypoints/content/Banner';
import type { TrialInput } from '@/lib/types';
import { CASES, loadFixture, NOW } from './helpers/fixture';

const det = (file: string) => {
  const url = CASES.find((c) => c.file === file)!.url;
  return detect(loadFixture(file, url), url, { now: NOW });
};

const input = (over: Partial<TrialInput> = {}): TrialInput => ({
  serviceName: 'StreamPlus',
  renewalDate: '2026-12-27',
  source: 'detected',
  ...over,
});

beforeEach(() => fakeBrowser.reset());

describe('track this trial: saving', () => {
  it('pre-fills from the detection, including a known cancel link', () => {
    const i = inputFromDetection(det('razorpay-chatgpt.html'));
    expect(i).toMatchObject({
      serviceName: 'OpenAI',
      renewalDate: '2027-12-20',
      price: { amount: 399, currency: 'INR' },
      frequency: 'monthly',
      cancelUrl: 'https://chatgpt.com/#settings/Account',
      cancelEndsFreePeriod: true,
      source: 'detected',
    });
  });

  it('uses the Google Play subscriptions page for Play trials', () => {
    expect(inputFromDetection(det('googleplay-trial.html')).cancelUrl).toBe(
      'https://play.google.com/store/account/subscriptions',
    );
  });

  it('validates required fields and links', () => {
    expect(validateInput({})).toMatchObject({ serviceName: expect.any(String), renewalDate: expect.any(String) });
    expect(validateInput(input({ cancelUrl: 'javascript:alert(1)' })).cancelUrl).toBeDefined();
    expect(validateInput(input({ renewalDate: '2026-13-45' })).renewalDate).toBeDefined();
    expect(validateInput(input({ cancelUrl: 'https://example.com/cancel' }))).toEqual({});
  });

  it('saves to chrome.storage.local and deduplicates by service and date', async () => {
    const a = await addTrial(input(), NOW);
    const b = await addTrial(input({ serviceName: '  streamplus ' }), NOW);
    const c = await addTrial(input({ renewalDate: '2027-01-27' }), NOW);
    expect(a.duplicate).toBe(false);
    expect(b).toEqual({ trial: a.trial, duplicate: true });
    expect(c.duplicate).toBe(false);
    const stored = await getTrials();
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ serviceName: 'StreamPlus', renewalDate: '2026-12-27', reminders: {} });
    expect(isSameTrial(stored[0]!, input())).toBe(true);
  });

  it('the service worker rejects invalid input and saves valid input', async () => {
    expect(await handleMessage({ type: 'trial:add', input: input({ serviceName: '' }) })).toMatchObject({
      errors: { serviceName: expect.any(String) },
    });
    expect(await getTrials()).toHaveLength(0);
    const res = (await handleMessage({ type: 'trial:add', input: input() })) as { duplicate: boolean };
    expect(res.duplicate).toBe(false);
    expect(await getTrials()).toHaveLength(1);
  });

  it('saves nothing when the checkout is abandoned after the banner appears', async () => {
    const doc = loadFixture('razorpay-subscription.html', CASES[0]!.url);
    const onSave = vi.fn();
    const host = mountBanner(doc, det('razorpay-subscription.html'), onSave);
    host.remove();
    expect(onSave).not.toHaveBeenCalled();
    expect(await getTrials()).toEqual([]);
  });
});

const tick = () => new Promise((r) => setTimeout(r, 20));

describe('track this trial: banner form', () => {
  it('opens an editable, pre-filled form and saves the edited details', async () => {
    const doc = loadFixture('razorpay-subscription.html', CASES[0]!.url);
    const onSave = vi.fn(async (i: TrialInput) => ({ trial: { renewalDate: i.renewalDate }, duplicate: false }));
    const shadow = mountBanner(doc, det('razorpay-subscription.html'), onSave).shadowRoot!;

    const track = Array.from(shadow.querySelectorAll('button')).find((b) => b.textContent === 'Track this trial')!;
    track.click();
    await tick();

    const field = (n: string) => shadow.querySelector(`[name="${n}"]`) as HTMLInputElement;
    expect(field('serviceName').value).toBe('StreamPlus');
    expect(field('renewalDate').value).toBe('2026-12-27');
    expect(field('price').value).toBe('149');
    expect((shadow.querySelector('[name="frequency"]') as HTMLSelectElement).value).toBe('monthly');

    field('renewalDate').value = '2026-12-28';
    field('renewalDate').dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    (shadow.querySelector('form') as HTMLFormElement).requestSubmit();
    await tick();

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0]![0];
    expect(saved).toMatchObject({
      serviceName: 'StreamPlus',
      renewalDate: '2026-12-28',
      price: { amount: 149, currency: 'INR' },
      mandateMax: { amount: 2000, currency: 'INR' },
      source: 'detected',
      editedFields: ['renewalDate'],
    });
    expect(shadow.textContent).toContain('Saved. Lapse will ask you on 25 Dec, 3 days before it renews.');
  });

  it('medium confidence asks "Track it?" with fields to fill', async () => {
    const doc = loadFixture('stripe-collapsed.html', CASES[5]!.url);
    const onSave = vi.fn(async () => ({}));
    const shadow = mountBanner(doc, det('stripe-collapsed.html'), onSave).shadowRoot!;
    const buttons = Array.from(shadow.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons).toContain('Track it');
    expect(buttons).toContain('Not a trial');
    Array.from(shadow.querySelectorAll('button')).find((b) => b.textContent === 'Track it')!.click();
    await tick();
    expect((shadow.querySelector('[name="price"]') as HTMLInputElement).value).toBe('');
    expect((shadow.querySelector('[name="serviceName"]') as HTMLInputElement).value).toBe('Lumen Pro');
  });

  it('shows validation errors instead of saving', async () => {
    const doc = loadFixture('stripe-collapsed.html', CASES[5]!.url);
    const onSave = vi.fn(async () => ({}));
    const shadow = mountBanner(doc, { ...det('stripe-collapsed.html'), terms: {} }, onSave).shadowRoot!;
    Array.from(shadow.querySelectorAll('button')).find((b) => b.textContent === 'Track it')!.click();
    await tick();
    (shadow.querySelector('form') as HTMLFormElement).requestSubmit();
    await tick();
    expect(onSave).not.toHaveBeenCalled();
    expect(shadow.textContent).toContain('Add the service name.');
    expect(shadow.textContent).toContain('Pick the date it renews.');
  });

  it('says so when the trial is already tracked', async () => {
    const doc = loadFixture('razorpay-subscription.html', CASES[0]!.url);
    const shadow = mountBanner(doc, det('razorpay-subscription.html'), async (i) => ({
      trial: { renewalDate: i.renewalDate },
      duplicate: true,
    })).shadowRoot!;
    Array.from(shadow.querySelectorAll('button')).find((b) => b.textContent === 'Track this trial')!.click();
    await tick();
    (shadow.querySelector('form') as HTMLFormElement).requestSubmit();
    await tick();
    expect(shadow.textContent).toContain('Already tracked.');
  });
});
