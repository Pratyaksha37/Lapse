import { test, expect } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

test.describe('yearly recap', () => {
  test('shows spent, kept, cancelled and money not wasted', async ({ context, extensionId }) => {
    const page = await context.newPage();
    // Clipboard permissions can't be granted to extension origins in automation: capture writes instead.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) },
      });
    });
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.getByRole('button', { name: 'Year recap' })).toHaveCount(0);

    const renewed = isoIn(-2);
    const base = { source: 'manual', reminders: {}, createdAt: at(-40), updatedAt: at(-2) };
    const inr = (amount: number) => ({ amount, currency: 'INR' });
    await page.evaluate(
      (trials) => chrome.storage.local.set({ trials }),
      [
        { ...base, id: 'a', serviceName: 'Netflix', renewalDate: renewed, price: inr(199), frequency: 'monthly', outcome: { kind: 'kept', at: at(-1) } },
        { ...base, id: 'b', serviceName: 'Spotify', renewalDate: renewed, price: inr(119), frequency: 'monthly', decision: { choice: 'cancel', at: at(-4) } },
        { ...base, id: 'c', serviceName: 'ChatGPT', renewalDate: renewed, price: inr(399), frequency: 'monthly', outcome: { kind: 'mistake', at: at(-1) } },
        { ...base, id: 'd', serviceName: 'Fitlife Gym', renewalDate: renewed, price: inr(2999), frequency: 'quarterly' },
      ],
    );
    await page.reload();
    const [recap] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Year recap' }).click()]);

    const year = renewed.slice(0, 4);
    await expect(recap.getByRole('heading', { level: 1 })).toContainText(`Your ${year}`);
    // Saved: Spotify 119×12 + ChatGPT 399×12 − one charge = 1,428 + 4,389.
    await expect(recap.getByTestId('stat-saved')).toContainText('₹5,817');
    await expect(recap.getByTestId('stat-saved')).toContainText('from 2 cancelled');
    // Spent: Netflix 199 + ChatGPT 399 + Gym 2,999.
    await expect(recap.getByTestId('stat-spent')).toContainText('₹3,597');
    await expect(recap.getByTestId('stat-kept')).toContainText('1');
    await expect(recap.getByTestId('stat-slipped')).toContainText('2');
    await expect(recap.getByTestId('stat-slipped')).toContainText('₹3,398 charged');
    await expect(recap.getByTestId('recap-highlight')).toContainText('Biggest save: ChatGPT, ₹4,389 a year. You decided 50% of renewals in time.');

    const list = recap.getByRole('list', { name: 'Trials this year' });
    await expect(list.locator('li')).toHaveCount(4);
    await expect(list.locator('li', { hasText: 'Fitlife Gym' })).toContainText('Renewed, no decision');
    await expect(list.locator('li', { hasText: 'Spotify' })).toContainText('+₹1,428/yr');

    await recap.getByRole('button', { name: 'Copy summary' }).click();
    await expect(recap.getByRole('button', { name: 'Copied' })).toBeVisible();
    const text = await recap.evaluate(() => (window as unknown as { copied: string }).copied);
    expect(text).toContain('₹5,817 a year not spent by cancelling 2 subscriptions');
    expect(text).not.toMatch(/Netflix|Spotify|ChatGPT|Fitlife/);
  });

  test('a year with no trials', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/recap.html?year=2031`);
    await expect(page.getByTestId('recap-empty')).toContainText('No trials renew in 2031');
  });
});
