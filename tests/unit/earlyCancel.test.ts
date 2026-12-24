import { describe, expect, it } from 'vitest';
import { earlyCancelWarning } from '@/lib/reminders';
import { explainTerms } from '@/lib/explain';
import { detect } from '@/lib/detect';
import { CASES, loadFixture, NOW } from './helpers/fixture';

const ist = (s: string) => new Date(`${s}+05:30`);

describe("don't cancel yet", () => {
  it('warns when cancelling early would end the free period, and says when Lapse will ask', () => {
    expect(earlyCancelWarning({ cancelEndsFreePeriod: true, renewalDate: '2027-11-04' }, ist('2027-06-01T10:00:00'))).toEqual({
      freeDaysLeft: 156,
      remindOn: '2027-11-01',
    });
  });

  it('does not warn inside the 3-day decision window', () => {
    expect(earlyCancelWarning({ cancelEndsFreePeriod: true, renewalDate: '2027-11-04' }, ist('2027-11-01T19:00:00'))).toBeUndefined();
  });

  it('does not warn when cancelling keeps the free period', () => {
    expect(earlyCancelWarning({ renewalDate: '2027-11-04' }, ist('2027-06-01T10:00:00'))).toBeUndefined();
  });

  it('the checkout banner says so for a ChatGPT Go style offer', () => {
    const c = CASES.find((x) => x.file === 'razorpay-chatgpt.html')!;
    const d = detect(loadFixture(c.file, c.url), c.url, { now: NOW });
    const w = explainTerms(d.terms, d.level).warnings.find((x) => x.kind === 'cancelEndsFree');
    expect(w?.text).toBe(
      'Cancelling during the free period ends it immediately. The best time to decide is just before it renews on 20 Dec 2027; Lapse will remind you 3 days before.',
    );
  });

  it('no such warning on offers that keep the free period', () => {
    const c = CASES.find((x) => x.file === 'razorpay-subscription.html')!;
    const d = detect(loadFixture(c.file, c.url), c.url, { now: NOW });
    expect(explainTerms(d.terms, d.level).warnings.map((w) => w.kind)).not.toContain('cancelEndsFree');
  });
});
