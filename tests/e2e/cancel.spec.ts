import { test, expect, storedTrials } from './fixtures';
import type { BrowserContext } from '@playwright/test';

async function addTrial(context: BrowserContext, extensionId: string, input: Record<string, unknown>) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  const res = await page.evaluate(
    (i) => chrome.runtime.sendMessage({ type: 'trial:add', input: { source: 'detected', renewalDate: '2027-12-20', ...i } }),
    input,
  );
  return { page, id: (res as { trial: { id: string } }).trial.id };
}

test.describe('cancel guide', () => {
  test('cancel page link, then mandate-revoke steps for the chosen UPI app', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, {
      serviceName: 'StreamPlus',
      cancelUrl: 'https://streamplus.example/account/cancel',
      mandateMax: { amount: 2000, currency: 'INR' },
      price: { amount: 149, currency: 'INR' },
      frequency: 'monthly',
    });
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}`);
    await page.getByRole('button', { name: 'Cancel it' }).click();
    expect((await storedTrials(context))[0]!.decision?.choice).toBe('cancel');

    const link = page.getByRole('link', { name: 'Open the StreamPlus cancel page' });
    await expect(link).toHaveAttribute('href', 'https://streamplus.example/account/cancel');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(page.getByText('This mandate allows debits of up to ₹2,000.')).toBeVisible();

    // Cancelled the service: prompt to also revoke the mandate.
    await page.getByRole('button', { name: 'I’ve cancelled it' }).click();
    await expect(page.getByRole('note')).toContainText('does not always stop the mandate');

    for (const name of ['Google Pay', 'PhonePe', 'Paytm', 'BHIM']) {
      await page.getByRole('radio', { name }).click();
      await expect(page.getByRole('list', { name: `${name} steps` })).toContainText('StreamPlus');
    }
    await page.getByRole('radio', { name: 'PhonePe' }).click();
    await expect(page.getByRole('list', { name: 'PhonePe steps' })).toContainText('Cancel AutoPay');

    // The UPI app choice is remembered.
    await page.reload();
    await expect(page.getByRole('radio', { name: 'PhonePe' })).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: 'I’ve revoked the mandate' }).click();
    await expect(page.getByRole('status')).toContainText('The mandate is revoked');
    expect((await storedTrials(context))[0]!.mandateRevoked).toBe(true);
  });

  test('loan mandates say they cannot be revoked from a UPI app', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, { serviceName: 'QuickLoan', nonRevocable: true });
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}&action=cancel`);
    await expect(page.getByTestId('non-revocable')).toContainText('Contact QuickLoan directly');
    await expect(page.getByRole('radiogroup', { name: 'UPI app' })).toHaveCount(0);
  });

  test('the notification Cancel button path opens the guide directly', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, { serviceName: 'Netflix', cancelUrl: 'https://www.netflix.com/cancelplan' });
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}&action=cancel`);
    await expect(page.getByRole('region', { name: 'Cancel guide' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the Netflix cancel page' })).toHaveAttribute('href', 'https://www.netflix.com/cancelplan');
  });
});
