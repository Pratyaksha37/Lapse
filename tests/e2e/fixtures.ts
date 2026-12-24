import { test as base, chromium, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Trial } from '../../lib/types';

const ROOT = process.cwd();
const EXTENSION = join(ROOT, '.output', 'chrome-mv3');
const FIXTURES = join(ROOT, 'tests', 'fixtures');

export const test = base.extend<{ context: BrowserContext; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      timezoneId: process.env.TZ ?? 'Asia/Kolkata',
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    // Serve saved checkout pages at their real provider URLs so the
    // content script's narrow host matches apply exactly as in production.
    await context.route(/^https:\/\/(checkout\.razorpay\.com|checkout\.stripe\.com|payments\.cashfree\.com|mercury\.phonepe\.com|play\.google\.com|padhoplus\.example\.in|blog\.example\.com|([a-z]+\.)?usage\.example|other\.example)\//, (route) => {
      const file = fixtureFor(route.request().url());
      if (!file) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Page</title><p>Hello</p>' });
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: readFileSync(join(FIXTURES, file), 'utf8') });
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    await use(worker.url().split('/')[2]!);
  },
});

export const expect = test.expect;

/** The `?fixture=<file>` query picks which saved page to serve. */
function fixtureFor(url: string): string | undefined {
  return new URL(url).searchParams.get('fixture') ?? undefined;
}

export function fixtureUrl(origin: string, file: string): string {
  return `${origin}/checkout?fixture=${file}`;
}

export async function serviceWorker(context: BrowserContext) {
  return context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
}

export function banner(page: Page) {
  return page.locator('lapse-banner .wrap');
}

/** Trials saved in the extension's chrome.storage.local. */
export async function storedTrials(context: BrowserContext): Promise<Trial[]> {
  const sw = await serviceWorker(context);
  return sw.evaluate(async () => ((await chrome.storage.local.get('trials')).trials as Trial[] | undefined) ?? []);
}
