import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';

const FIXTURES = join(__dirname, '..', '..', 'fixtures');

/** Loads a saved checkout page into a real happy-dom window (so computed styles work). */
export function loadFixture(name: string, url: string): Document {
  const html = readFileSync(join(FIXTURES, name), 'utf8');
  return loadHtml(html, url);
}

export function loadHtml(html: string, url = 'https://example.com/'): Document {
  const window = new Window({ url });
  window.document.write(html);
  return window.document as unknown as Document;
}

/** Fixed "now" for detection tests: 20 Dec 2026, 10:00 IST. */
export const NOW = new Date('2026-12-20T04:30:00Z');

export interface FixtureCase {
  file: string;
  url: string;
  level: 'high' | 'medium' | 'low';
}

export const CASES: FixtureCase[] = [
  { file: 'razorpay-subscription.html', url: 'https://checkout.razorpay.com/v1/checkout-frame', level: 'high' },
  { file: 'razorpay-chatgpt.html', url: 'https://checkout.razorpay.com/v1/checkout-frame', level: 'high' },
  { file: 'razorpay-onetime.html', url: 'https://checkout.razorpay.com/v1/checkout-frame', level: 'low' },
  { file: 'stripe-trial-usd.html', url: 'https://checkout.stripe.com/c/pay/cs_test_a1', level: 'high' },
  { file: 'stripe-onetime.html', url: 'https://checkout.stripe.com/c/pay/cs_test_b2', level: 'low' },
  { file: 'stripe-collapsed.html', url: 'https://checkout.stripe.com/c/pay/cs_test_c3', level: 'medium' },
  { file: 'cashfree-mandate.html', url: 'https://payments.cashfree.com/order/#abc', level: 'high' },
  { file: 'phonepe-autopay.html', url: 'https://mercury.phonepe.com/transact/pg?token=x', level: 'high' },
  { file: 'googleplay-trial.html', url: 'https://play.google.com/store/apps/details?id=com.tunewave', level: 'high' },
  { file: 'text-hindi.html', url: 'https://padhoplus.example.in/checkout', level: 'high' },
  { file: 'text-blog.html', url: 'https://blog.example.com/free-trials', level: 'low' },
];
