import { test, expect, serviceWorker, storedTrials } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA'); // YYYY-MM-DD, local
};

test.describe('decision prompts', () => {
  test('schedules the first prompt 3 days before at 7 PM', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await page.evaluate(
      (renewalDate) => chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName: 'Netflix', renewalDate, source: 'manual' } }),
      isoIn(10),
    );
    const sw = await serviceWorker(context);
    await expect
      .poll(async () => sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => [a.name.split(':')[1], a.scheduledTime])))
      .toHaveLength(1);
    const alarms = await sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => ({ name: a.name, when: a.scheduledTime })));
    expect(alarms[0]!.name).toMatch(/^lapse:first:/);
    const at = new Date(alarms[0]!.when);
    expect(at.getHours()).toBe(19);
    expect(at.toLocaleDateString('en-CA')).toBe(isoIn(7));
  });

  test('a trial renewing in 2 days is prompted now; Keep records the decision and clears alarms', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const sw = await serviceWorker(context);
    await page.evaluate(
      (renewalDate) =>
        chrome.runtime.sendMessage({
          type: 'trial:add',
          input: { serviceName: 'StreamPlus', renewalDate, price: { amount: 149, currency: 'INR' }, frequency: 'monthly', source: 'manual' },
        }),
      isoIn(2),
    );

    // The alarm fires and shows a notification with Keep / Cancel.
    await expect.poll(async () => (await storedTrials(context))[0]?.reminders.first, { timeout: 15_000 }).toBeTruthy();
    const notes = await sw.evaluate(() => chrome.notifications.getAll());
    expect(Object.keys(notes)).toHaveLength(1);

    // Final prompt is now scheduled for 1 day before at 7 PM.
    await expect
      .poll(async () => sw.evaluate(async () => (await chrome.alarms.getAll()).map((a) => a.name.split(':')[1])))
      .toEqual(['final']);

    // Decide from the decision page.
    const id = (await storedTrials(context))[0]!.id;
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}`);
    await expect(page.getByRole('heading', { name: 'Keep it for ₹149 a month?' })).toBeVisible();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('status')).toContainText('Kept. It renews on purpose');
    expect((await storedTrials(context))[0]!.decision?.choice).toBe('keep');
    await expect.poll(async () => sw.evaluate(async () => (await chrome.alarms.getAll()).length)).toBe(0);
    await expect.poll(async () => Object.keys(await sw.evaluate(() => chrome.notifications.getAll())).length).toBe(0);
  });
});
