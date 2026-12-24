import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { canonicalService, scrubCancelPage, scrubText, stubCancelMapClient, toReport, type CancelMapClient } from '@/lib/cancelMap';
import { addTrial, getOutbox, getTrials, setSettings, updateTrial } from '@/lib/storage';
import { handleMessage } from '@/lib/handlers';

beforeEach(() => fakeBrowser.reset());

describe('anonymising cancel reports', () => {
  it('uses the canonical service name', () => {
    expect(canonicalService('Spotify Premium Family')).toBe('Spotify');
    expect(canonicalService('  My   Local Gym ')).toBe('my local gym');
  });

  it.each([
    ['https://www.spotify.com/account/subscription/', 'https://www.spotify.com/account/subscription/'],
    ['https://chatgpt.com/#settings/Account', 'https://chatgpt.com/#settings/Account'],
    ['https://example.com/account/12345/cancel?token=abc&email=a@b.c', 'https://example.com/account/cancel'],
    ['https://example.com/u/9f8e7d6c5b4a39281706f5e4d3c2b1a0/cancel', 'https://example.com/u/cancel'],
    ['https://example.com/cancel#token=xyz123', 'https://example.com/cancel'],
    ['javascript:alert(1)', undefined],
    [undefined, undefined],
  ])('cancel page %s → %s', (input, out) => {
    expect(scrubCancelPage(input)).toBe(out);
  });

  it('scrubs identifying details from tips', () => {
    expect(scrubText('Mail me at priya.s@gmail.com or call +91 98765 43210, my UPI is priya@okaxis. See https://x.com/a?b=c')).toBe(
      'Mail me at [email] or call [number], my UPI is [upi id]. See [link]',
    );
    expect(scrubText('x'.repeat(500))).toHaveLength(300);
    expect(scrubText('   ')).toBeUndefined();
  });

  it('a report has no ids, exact times or account details', () => {
    const r = toReport(
      { serviceName: 'Netflix', cancelUrl: 'https://www.netflix.com/cancelplan?acct=99887766' },
      'hard',
      'Hidden under Account. Ref 1234567890',
      'gpay',
      new Date('2027-03-15T10:20:30Z'),
    );
    expect(r).toEqual({
      service: 'Netflix',
      cancelPage: 'https://www.netflix.com/cancelplan',
      difficulty: 'hard',
      steps: 'Hidden under Account. Ref [number]',
      revokedVia: 'gpay',
      month: '2027-03',
    });
  });

  it('the stub client is not live and sends nothing', async () => {
    expect(stubCancelMapClient.live).toBe(false);
    expect(await stubCancelMapClient.submit([])).toEqual({ sent: 0 });
    expect(await stubCancelMapClient.lookup('Netflix')).toBeUndefined();
  });
});

describe('opt-in queue', () => {
  const setup = async () => {
    const { trial } = await addTrial({ serviceName: 'Netflix', renewalDate: '2027-01-10', source: 'manual', cancelUrl: 'https://www.netflix.com/cancelplan' });
    return trial.id;
  };

  it('keeps the rating on the trial but queues nothing without opt-in', async () => {
    const id = await setup();
    expect(await handleMessage({ type: 'cancelMap:report', id, difficulty: 'easy' })).toMatchObject({ queued: 0 });
    expect((await getTrials())[0]!.cancelFeedback).toMatchObject({ difficulty: 'easy' });
    expect(await getOutbox()).toEqual([]);
  });

  it('queues an anonymised report when opted in, and opting out deletes the queue', async () => {
    const id = await setup();
    await updateTrial(id, { mandateRevoked: true });
    await setSettings({ upiApp: 'phonepe' });
    await handleMessage({ type: 'cancelMap:setShare', share: true });
    expect(await handleMessage({ type: 'cancelMap:report', id, difficulty: 'hard', steps: 'call 9876543210' })).toMatchObject({ queued: 1 });
    const [report] = await getOutbox();
    expect(report).toMatchObject({ service: 'Netflix', difficulty: 'hard', steps: 'call [number]', revokedVia: 'phonepe' });
    expect(JSON.stringify(report)).not.toContain(id);
    await handleMessage({ type: 'cancelMap:setShare', share: false });
    expect(await getOutbox()).toEqual([]);
  });

  it('submits through a live client and clears what was sent', async () => {
    const id = await setup();
    await setSettings({ shareCancelMap: true });
    const live: CancelMapClient = { live: true, submit: vi.fn(async (r) => ({ sent: r.length })), lookup: vi.fn() };
    expect(await handleMessage({ type: 'cancelMap:report', id, difficulty: 'ok' }, undefined, undefined, live)).toMatchObject({ queued: 0 });
    expect(live.submit).toHaveBeenCalledTimes(1);
    expect(await getOutbox()).toEqual([]);
  });
});
