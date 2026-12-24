import { readFileSync } from 'node:fs';
import { test, expect, fixtureUrl, banner, storedTrials } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

test.describe('popup list', () => {
  test('lists trials by next renewal with days left; edit, remove, export, import, delete all', async ({ context, extensionId }) => {
    const page = await context.newPage();
    page.on('dialog', (d) => void d.accept());
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    for (const [serviceName, days] of [['Netflix', 40], ['Spotify', 2], ['Perplexity', 6]] as const) {
      await page.evaluate(
        (i) => chrome.runtime.sendMessage({ type: 'trial:add', input: { ...i, source: 'manual', price: { amount: 199, currency: 'INR' }, frequency: 'monthly' } }),
        { serviceName, renewalDate: isoIn(days) },
      );
    }
    const list = page.getByRole('list', { name: 'Tracked trials' });
    const rows = list.locator(':scope > li');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Spotify');
    await expect(rows.nth(0)).toContainText('2 days left');
    await expect(rows.nth(1)).toContainText('Perplexity');
    await expect(rows.nth(1)).toContainText('6 days left');
    await expect(rows.nth(2)).toContainText('Netflix');
    await expect(rows.nth(2)).toContainText('40 days left');
    await expect(rows.nth(0)).toContainText('₹199 a month');

    // One-tap edit of a wrong date re-sorts the list.
    await rows.nth(0).getByRole('button', { name: 'Edit' }).click();
    await page.locator('input[name="renewalDate"]').fill(isoIn(60));
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(rows.nth(2)).toContainText('Spotify');
    await expect(rows.nth(2)).toContainText('60 days left');

    // Remove.
    await rows.filter({ hasText: 'Perplexity' }).getByRole('button', { name: 'Remove' }).click();
    await expect(rows).toHaveCount(2);

    // Export as JSON.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^lapse-export-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await download.path();
    const dump = JSON.parse(readFileSync(file, 'utf8'));
    expect(dump.trials.map((t: { serviceName: string }) => t.serviceName).sort()).toEqual(['Netflix', 'Spotify']);

    // Delete everything, then import the export back.
    await page.getByRole('button', { name: 'Delete all' }).click();
    await expect(page.getByRole('status')).toHaveText('All Lapse data deleted.');
    await expect(page.getByText('No trials tracked yet.')).toBeVisible();
    expect(await storedTrials(context)).toEqual([]);

    await page.getByLabel('Import').setInputFiles(file);
    await expect(page.getByRole('status')).toHaveText('Imported 2 trials.');
    await expect(rows).toHaveCount(2);
  });

  test('Check this page runs detection on the current tab', async ({ context, extensionId }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const target = await context.newPage();
    await target.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-subscription.html'));
    await banner(target).getByRole('button', { name: 'Dismiss' }).click();
    await target.bringToFront();
    await popup.getByRole('button', { name: 'Check this page' }).click();
    await expect(popup.getByRole('status')).toHaveText('Found trial terms. See the banner on the page.');
    await expect(banner(target)).toContainText('This sets up AutoPay');
  });

  test('Check this page reports when nothing is found', async ({ context, extensionId }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const target = await context.newPage();
    await target.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-onetime.html'));
    await target.bringToFront();
    await popup.getByRole('button', { name: 'Check this page' }).click();
    await expect(popup.getByRole('status')).toHaveText('No trial terms found on this page. You can add it by hand.');
  });
});
