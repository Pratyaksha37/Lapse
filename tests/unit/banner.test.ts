import { describe, expect, it } from 'vitest';
import { explainTerms } from '@/lib/explain';
import { detect } from '@/lib/detect';
import { mountBanner } from '@/entrypoints/content/Banner';
import { CASES, loadFixture, NOW } from './helpers/fixture';

const det = (file: string) => {
  const url = CASES.find((c) => c.file === file)!.url;
  return detect(loadFixture(file, url), url, { now: NOW });
};

describe('plain-words explanation', () => {
  it('explains a mandate far above the price', () => {
    const e = explainTerms(det('razorpay-subscription.html').terms, 'high');
    expect(e.headline).toBe('This sets up AutoPay of up to ₹2,000 a month, valid until 31 Dec 2031, not ₹149.');
    expect(e.lines).toContain('Free until 27 Dec 2026 (7 days).');
    expect(e.lines).toContain('Then ₹149 a month.');
    expect(e.lines).toContain('Renews automatically unless you cancel.');
    expect(e.warnings.map((w) => w.kind)).toContain('mandateHigh');
  });

  it('does not warn when the mandate equals the price', () => {
    const e = explainTerms(det('razorpay-chatgpt.html').terms, 'high');
    expect(e.headline).toBe('This sets up AutoPay of up to ₹399 a month, valid until 20 Dec 2035.');
    expect(e.warnings.map((w) => w.kind)).not.toContain('mandateHigh');
  });

  it('shows USD with an approximate INR estimate', () => {
    const e = explainTerms(det('stripe-trial-usd.html').terms, 'high');
    expect(e.headline).toMatch(/^Free for 7 days, then \$10 \(approx\. ₹880\) a month\.$/);
  });

  it('asks instead of asserting at medium confidence', () => {
    expect(explainTerms(det('stripe-collapsed.html').terms, 'medium').headline).toBe('Looks like a trial. Track it?');
  });

  it('flags non-revocable loan mandates', () => {
    const e = explainTerms({ isMandate: true, nonRevocable: true }, 'high');
    expect(e.warnings.map((w) => w.kind)).toContain('nonRevocable');
  });

  it('uses neutral wording', () => {
    for (const c of CASES) {
      const d = det(c.file);
      const e = explainTerms(d.terms, d.level);
      const all = [e.headline, ...e.lines, ...e.warnings.map((w) => w.text)].join(' ');
      expect(all).not.toMatch(/wast|scam|trap|!|hurry|don't pay/i);
    }
  });
});

describe('banner never blocks the checkout', () => {
  it('renders in a zero-size fixed host with the explanation, and dismisses', async () => {
    const doc = loadFixture('razorpay-subscription.html', CASES[0]!.url);
    const host = mountBanner(doc, det('razorpay-subscription.html'), async () => ({}));
    const shadow = host.shadowRoot!;
    expect(shadow.textContent).toContain('This sets up AutoPay of up to ₹2,000 a month');
    expect(host.getAttribute('style')).toMatch(/position:fixed/);
    expect(host.getAttribute('style')).toMatch(/width:0;height:0/);
    // Payment form is untouched and still present.
    expect(doc.querySelector('form button')!.textContent).toBe('Authorise AutoPay');
    (shadow.querySelector('button[aria-label="Dismiss"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 10));
    expect(host.isConnected).toBe(false);
  });

  it('is not read back by detection (no self-detection loop)', () => {
    const doc = loadFixture('razorpay-onetime.html', CASES[2]!.url);
    mountBanner(doc, det('razorpay-subscription.html'), async () => ({}));
    expect(detect(doc, CASES[2]!.url, { now: NOW }).level).toBe('low');
  });
});
