import { describe, expect, it } from 'vitest';
import { detect, levelFor, HIGH_CONFIDENCE, MEDIUM_CONFIDENCE } from '@/lib/detect';
import { findAdapter, CONTENT_MATCHES, ADAPTERS } from '@/lib/detect/adapters';
import { runRules } from '@/lib/detect/rules';
import { visibleText } from '@/lib/detect/visibleText';
import { CASES, loadFixture, loadHtml, NOW } from './helpers/fixture';

describe('provider adapters', () => {
  it.each([
    ['https://checkout.razorpay.com/v1/checkout-frame', 'razorpay'],
    ['https://api.razorpay.com/v1/checkout/embedded', 'razorpay'],
    ['https://rzp.io/l/abc', 'razorpay'],
    ['https://payments.cashfree.com/order', 'cashfree'],
    ['https://mercury.phonepe.com/transact', 'phonepe'],
    ['https://checkout.stripe.com/c/pay/cs_1', 'stripe'],
    ['https://buy.stripe.com/test_123', 'stripe'],
    ['https://play.google.com/store/apps/details?id=x', 'googleplay'],
  ])('%s is handled by %s', (url, id) => {
    expect(findAdapter(url)?.id).toBe(id);
  });

  it.each(['https://www.phonepe.com/', 'https://stripe.com/pricing', 'https://evilrazorpay.com/', 'not a url'])(
    'ignores %s',
    (url) => {
      expect(findAdapter(url)).toBeUndefined();
    },
  );

  it('keeps content-script matches narrow (https, no all-urls)', () => {
    expect(CONTENT_MATCHES.length).toBeGreaterThan(0);
    for (const m of CONTENT_MATCHES) {
      expect(m.startsWith('https://')).toBe(true);
      expect(m).not.toContain('<all_urls>');
      expect(m).not.toMatch(/^https:\/\/\*\/?/);
    }
  });

  it('versions every adapter', () => {
    for (const a of ADAPTERS) expect(a.version).toBeGreaterThanOrEqual(1);
  });
});

describe('text rules (English and Hindi)', () => {
  it.each([
    ['Start your free trial today', 'trial'],
    ['Free for 7 days', 'trial'],
    ['12 months free', 'trial'],
    ['7-day free trial', 'trial'],
    ['First month free', 'trial'],
    ['7 दिन मुफ़्त', 'trial'],
    ['मुफ़्त ट्रायल शुरू करें', 'trial'],
    ['then ₹399/month', 'renewal'],
    ['then Rs. 1,299 per year', 'renewal'],
    ['Auto-renews every month', 'renewal'],
    ['Your plan renews automatically', 'renewal'],
    ['अपने आप रिन्यू होगी', 'renewal'],
    ['Set up UPI AutoPay', 'mandate'],
    ['e-Mandate registration', 'mandate'],
    ['ऑटोपे मैंडेट', 'mandate'],
  ] as const)('"%s" is a %s signal', (text, kind) => {
    expect(runRules(text)[kind].length).toBeGreaterThan(0);
  });

  it('does not treat a plain price as a trial or renewal', () => {
    const hits = runRules('Pay ₹499 for your order');
    expect(hits.trial).toEqual([]);
    expect(hits.renewal).toEqual([]);
    expect(hits.mandate).toEqual([]);
  });
});

describe('visible text only', () => {
  it('never reads input values, hidden or collapsed content', () => {
    const doc = loadHtml(`<body>
      <p>Visible terms</p>
      <input value="4111 1111 1111 1111"><textarea>secret otp 123456</textarea>
      <select><option>hidden option</option></select>
      <div style="display:none">display none text</div>
      <div hidden>hidden attr text</div>
      <details><summary>More</summary><p>collapsed text</p></details>
      <script>var pin = 1234</script>
    </body>`);
    const text = visibleText(doc.body);
    expect(text).toContain('Visible terms');
    expect(text).toContain('More');
    for (const s of ['4111', 'otp', 'hidden option', 'display none', 'hidden attr', 'collapsed text', 'pin']) {
      expect(text).not.toContain(s);
    }
  });

  it('reads open <details>', () => {
    const doc = loadHtml('<body><details open><summary>S</summary><p>open text</p></details></body>');
    expect(visibleText(doc.body)).toContain('open text');
  });
});

describe('confidence', () => {
  it('maps scores to levels', () => {
    expect(levelFor(HIGH_CONFIDENCE)).toBe('high');
    expect(levelFor(MEDIUM_CONFIDENCE)).toBe('medium');
    expect(levelFor(MEDIUM_CONFIDENCE - 0.01)).toBe('low');
  });

  it.each(CASES)('$file → $level', ({ file, url, level }) => {
    const d = detect(loadFixture(file, url), url, { now: NOW });
    expect(d.level, d.signals.join(' | ') + ` score=${d.score}`).toBe(level);
    expect(d.url).toBe(url);
    expect(d.detectedAt).toBe(NOW.toISOString());
  });

  it('meets the target of >85% detection on supported trial checkouts with no wrong banners', () => {
    const trials = CASES.filter((c) => c.level !== 'low');
    const negatives = CASES.filter((c) => c.level === 'low');
    const detected = trials.filter((c) => detect(loadFixture(c.file, c.url), c.url, { now: NOW }).level !== 'low');
    const falseBanners = negatives.filter((c) => detect(loadFixture(c.file, c.url), c.url, { now: NOW }).level !== 'low');
    expect(detected.length / trials.length).toBeGreaterThan(0.85);
    expect(falseBanners).toEqual([]);
  });
});
