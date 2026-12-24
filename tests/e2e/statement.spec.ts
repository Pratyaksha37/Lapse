import { join } from 'node:path';
import { test, expect, storedTrials } from './fixtures';

const pdf = (f: string) => join(process.cwd(), 'tests', 'fixtures', 'statements', f);

test.describe('bank-statement PDF import', () => {
  test('reads a statement on the device and tracks chosen subscriptions', async ({ context, extensionId }) => {
    const page = await context.newPage();
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('chrome-extension://') && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) external.push(r.url());
    });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    // Already tracking Spotify: it must show as tracked and not be pre-selected.
    await page.evaluate(() => chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName: 'Spotify', renewalDate: '2099-01-12', source: 'manual' } }));

    await page.goto(`chrome-extension://${extensionId}/statement.html`);
    await page.getByLabel('Statement PDF').setInputFiles(pdf('hdfc-style.pdf'));
    const list = page.getByRole('list', { name: 'Found subscriptions' });
    await expect(page.getByRole('region', { name: 'Repeating debits' })).toContainText('Read 26 transactions and found 5 repeating debits');
    await expect(list.locator('li')).toHaveCount(5);

    const box = (name: string) => list.getByRole('checkbox', { name: `Track ${name}` });
    await expect(box('Netflix')).toBeChecked();
    await expect(box('Rent Landlord')).not.toBeChecked(); // a plain transfer, not an auto-debit
    await expect(box('Fitlife Gym')).toBeChecked();
    await expect(box('ChatGPT')).not.toBeChecked(); // seen once: opt in only
    await expect(box('Spotify')).toBeDisabled();
    await expect(list.locator('li', { hasText: 'Spotify' })).toContainText('Already tracked');
    await expect(list.locator('li', { hasText: 'Netflix' })).toContainText('AutoPay mandate');
    await expect(list.locator('li', { hasText: 'Netflix' })).toContainText('₹199 a month');

    await box('ChatGPT').check();
    await page.getByRole('button', { name: 'Track 3 selected' }).click();
    await expect(page.getByRole('status')).toContainText('Tracking 3 subscriptions');

    const trials = await storedTrials(context);
    const byName = Object.fromEntries(trials.map((t) => [t.serviceName, t]));
    expect(Object.keys(byName).sort()).toEqual(['ChatGPT', 'Fitlife Gym', 'Netflix', 'Spotify']);
    expect(byName.Netflix).toMatchObject({ source: 'statement', price: { amount: 199, currency: 'INR' }, frequency: 'monthly', cancelUrl: 'https://www.netflix.com/cancelplan' });
    expect(byName.Netflix!.renewalDate.endsWith('-05')).toBe(true);
    expect(byName['Fitlife Gym']).toMatchObject({ frequency: 'quarterly', price: { amount: 2999 } });
    // Nothing from the statement itself is kept.
    const raw = JSON.stringify(await page.evaluate(() => chrome.storage.local.get(null)));
    expect(raw).not.toMatch(/SALARY|LANDLORD|XXXXXXXX1234|SWIGGY/);
    expect(external).toEqual([]);
  });

  test('password-protected statement: wrong password, then right one', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/statement.html`);
    await page.getByLabel('Statement PDF').setInputFiles(pdf('protected.pdf'));
    const form = page.getByRole('form', { name: 'Statement password' });
    await expect(form).toContainText('This statement is password-protected');
    await form.getByLabel('PDF password').fill('nope');
    await form.getByRole('button', { name: 'Open' }).click();
    await expect(form.getByRole('alert')).toContainText('didn’t work');
    await expect(form.getByLabel('PDF password')).toHaveValue('');
    await form.getByLabel('PDF password').fill('test1234');
    await form.getByRole('button', { name: 'Open' }).click();
    await expect(page.getByRole('list', { name: 'Found subscriptions' }).locator('li')).toHaveCount(1);
    await expect(page.getByRole('list', { name: 'Found subscriptions' })).toContainText('Jiohotstar');
    const raw = JSON.stringify(await page.evaluate(() => chrome.storage.local.get(null)));
    expect(raw).not.toContain('test1234');
  });

  test('a PDF that is not a statement', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/statement.html`);
    await page.getByLabel('Statement PDF').setInputFiles(pdf('not-a-statement.pdf'));
    await expect(page.getByTestId('no-results')).toContainText('found no transactions');
  });

  test('popup opens the statement scanner', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const [opened] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Scan statement' }).click()]);
    await expect(opened).toHaveURL(/statement\.html$/);
  });
});
