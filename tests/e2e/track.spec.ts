import { test, expect, fixtureUrl, banner, serviceWorker } from './fixtures';

test.describe('Track this trial in Chromium', () => {
  test('saves the edited, detected trial on the device and dedupes a second tab', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-chatgpt.html'));
    const b = banner(page);
    await b.getByRole('button', { name: 'Track this trial' }).click();
    await expect(b.locator('input[name="serviceName"]')).toHaveValue('OpenAI');
    await b.locator('input[name="serviceName"]').fill('ChatGPT Go');
    await b.getByRole('button', { name: 'Save' }).click();
    await expect(b.getByRole('status')).toContainText('Saved. Lapse will ask you on');

    const sw = await serviceWorker(context);
    const trials = await sw.evaluate(async () => (await chrome.storage.local.get('trials')).trials);
    expect(trials).toHaveLength(1);
    expect(trials[0]).toMatchObject({
      serviceName: 'ChatGPT Go',
      price: { amount: 399, currency: 'INR' },
      frequency: 'monthly',
      mandateMax: { amount: 399, currency: 'INR' },
      cancelEndsFreePeriod: true,
      source: 'detected',
      editedFields: ['serviceName'],
    });

    // Same checkout in another tab: deduplicated.
    const page2 = await context.newPage();
    await page2.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-chatgpt.html'));
    await banner(page2).getByRole('button', { name: 'Track this trial' }).click();
    await banner(page2).locator('input[name="serviceName"]').fill('chatgpt go');
    await banner(page2).getByRole('button', { name: 'Save' }).click();
    await expect(banner(page2).getByRole('status')).toContainText('Already tracked');
    const after = await sw.evaluate(async () => (await chrome.storage.local.get('trials')).trials);
    expect(after).toHaveLength(1);
  });

  test('saves nothing if the user leaves without clicking Track', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-subscription.html'));
    await expect(banner(page)).toBeVisible();
    await page.close();
    const sw = await serviceWorker(context);
    const trials = await sw.evaluate(async () => (await chrome.storage.local.get('trials')).trials);
    expect(trials ?? []).toHaveLength(0);
  });
});
