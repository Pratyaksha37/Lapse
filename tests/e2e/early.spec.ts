import type { BrowserContext } from '@playwright/test';
import { test, expect, fixtureUrl, banner, storedTrials } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

async function addTrial(context: BrowserContext, extensionId: string, days: number) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  const res = await page.evaluate(
    (renewalDate) =>
      chrome.runtime.sendMessage({
        type: 'trial:add',
        input: {
          serviceName: 'ChatGPT Go',
          renewalDate,
          price: { amount: 399, currency: 'INR' },
          frequency: 'monthly',
          cancelUrl: 'https://chatgpt.com/#settings/Account',
          cancelEndsFreePeriod: true,
          source: 'detected',
        },
      }),
    isoIn(days),
  );
  return { page, id: (res as { trial: { id: string } }).trial.id };
}

test.describe("don't cancel yet", () => {
  test('checkout banner warns not to cancel early', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-chatgpt.html'));
    const w = banner(page).locator('[data-warning="cancelEndsFree"]');
    await expect(w).toContainText("Don't cancel early");
    await expect(w).toContainText('Cancelling during the free period ends it immediately.');
  });

  test('cancelling months early warns first; Remind me then keeps it undecided', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, 200);
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}`);
    await page.getByRole('button', { name: 'Cancel it' }).click();
    const warn = page.getByRole('region', { name: "Don't cancel yet" });
    await expect(warn).toContainText('ends your free period immediately');
    await expect(warn).toContainText('You would lose 200 days of free use.');
    await page.getByRole('button', { name: 'Remind me then' }).click();
    await expect(page.getByRole('status')).toContainText('OK. Lapse will ask you on');
    const [t] = await storedTrials(context);
    expect(t!.decision).toBeUndefined();
  });

  test('Cancel anyway proceeds to the cancel guide and records the decision', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, 200);
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}&action=cancel`);
    await expect(page.getByRole('region', { name: "Don't cancel yet" })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel anyway' }).click();
    await expect(page.getByRole('region', { name: 'Cancel guide' })).toBeVisible();
    expect((await storedTrials(context))[0]!.decision?.choice).toBe('cancel');
  });

  test('inside the decision window there is no warning', async ({ context, extensionId }) => {
    const { page, id } = await addTrial(context, extensionId, 2);
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}`);
    await page.getByRole('button', { name: 'Cancel it' }).click();
    await expect(page.getByRole('region', { name: 'Cancel guide' })).toBeVisible();
    await expect(page.getByRole('region', { name: "Don't cancel yet" })).toHaveCount(0);
  });
});
