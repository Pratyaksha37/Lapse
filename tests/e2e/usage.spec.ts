import { test, expect, serviceWorker, storedTrials } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

test.describe('usage context', () => {
  test('opt in for one domain, count days visited, show it, then stop', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const res = await page.evaluate(
      (renewalDate) =>
        chrome.runtime.sendMessage({
          type: 'trial:add',
          input: { serviceName: 'UsageApp', renewalDate, cancelUrl: 'https://usage.example/account', price: { amount: 299, currency: 'INR' }, frequency: 'monthly', source: 'manual' },
        }),
      isoIn(20),
    );
    const id = (res as { trial: { id: string } }).trial.id;
    const sw = await serviceWorker(context);

    // Nothing is counted before the user opts in.
    expect(await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).toEqual([]);

    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}`);
    const usage = page.getByRole('region', { name: 'Usage' });
    await expect(usage.locator('input[name="serviceDomain"]')).toHaveValue('usage.example');
    await usage.getByRole('button', { name: 'Count my visits' }).click();
    await expect(usage.getByRole('status')).toHaveText('You have not used it since you started.');

    await expect
      .poll(async () => (await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts()))[0]?.matches?.sort())
      .toEqual(['https://*.usage.example/*', 'https://usage.example/*']);

    // Visits to the service's site (and subdomains) count once per day; other sites never.
    const site = await context.newPage();
    await site.goto('https://app.usage.example/dashboard?private=1');
    await expect.poll(async () => (await storedTrials(context))[0]!.usageDays).toEqual([new Date().toLocaleDateString('en-CA')]);
    await site.goto('https://usage.example/other');
    await site.goto('https://other.example/');
    await site.waitForTimeout(500);
    const [t] = await storedTrials(context);
    expect(t!.usageDays).toHaveLength(1);
    expect(JSON.stringify(t)).not.toContain('private');

    await expect(usage.getByRole('status')).toHaveText('You used it on 1 day.');
    await expect(page.getByTestId('usage-line')).toHaveText('You used it on 1 day.');

    // Popup shows it too.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.getByRole('list', { name: 'Tracked trials' })).toContainText('You used it on 1 day.');

    // Stop counting: the script is unregistered.
    await usage.getByRole('button', { name: 'Stop counting' }).click();
    await expect(usage.getByRole('button', { name: 'Count my visits' })).toBeVisible();
    await expect.poll(async () => sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).toEqual([]);
  });

  test('rejects a website that is not a domain', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const res = await page.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName: 'Mystery', renewalDate: '2099-01-01', source: 'manual' } }),
    );
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${(res as { trial: { id: string } }).trial.id}`);
    const usage = page.getByRole('region', { name: 'Usage' });
    await usage.locator('input[name="serviceDomain"]').fill('not a site');
    await usage.getByRole('button', { name: 'Count my visits' }).click();
    await expect(usage.getByText('Enter the service’s website, like chatgpt.com.')).toBeVisible();
  });
});
