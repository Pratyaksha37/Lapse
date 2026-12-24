import { test, expect, storedTrials } from './fixtures';

test.describe('manual add in the popup', () => {
  test('adds a trial with service, date, price and cancel link in under 15 seconds', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const started = Date.now();

    await page.getByRole('button', { name: '+ Add trial' }).click();
    // Service field is focused; picking a known service fills its cancel link.
    await expect(page.locator('input[name="serviceName"]')).toBeFocused();
    await page.keyboard.type('Spotify');
    await page.getByRole('button', { name: '+1 month' }).click();
    await page.locator('input[name="price"]').fill('119');
    await expect(page.locator('input[name="cancelUrl"]')).toHaveValue('https://www.spotify.com/account/subscription/');
    await page.keyboard.press('Enter');

    await expect(page.getByRole('status')).toHaveText('Tracking Spotify.');
    expect(Date.now() - started).toBeLessThan(15_000);
    await expect(page.getByRole('list', { name: 'Tracked trials' })).toContainText('Spotify');
    const trials = await storedTrials(context);
    expect(trials).toHaveLength(1);
    expect(trials[0]).toMatchObject({
      serviceName: 'Spotify',
      price: { amount: 119, currency: 'INR' },
      frequency: 'monthly',
      cancelUrl: 'https://www.spotify.com/account/subscription/',
      source: 'manual',
    });
    expect(trials[0]!.renewalDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('a custom service with a typed date and link', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await page.getByRole('button', { name: '+ Add trial' }).click();
    await page.locator('input[name="serviceName"]').fill('Canvaz Pro');
    await page.locator('input[name="renewalDate"]').fill('2027-02-01');
    await page.locator('input[name="price"]').fill('499');
    await page.locator('select[name="frequency"]').selectOption('yearly');
    await page.locator('input[name="cancelUrl"]').fill('https://canvaz.example/account');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Tracking Canvaz Pro.');
  });

  test('shows what is missing instead of saving', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await page.getByRole('button', { name: '+ Add trial' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Add the service name.')).toBeVisible();
    await expect(page.getByText('Pick the date it renews.')).toBeVisible();
    await page.locator('input[name="serviceName"]').fill('X');
    await page.locator('input[name="renewalDate"]').fill('2027-02-01');
    await page.locator('input[name="cancelUrl"]').fill('not a link');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Enter a full link starting with https://')).toBeVisible();
  });
});
