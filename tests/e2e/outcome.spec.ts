import { test, expect, storedTrials } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

test.describe('outcome marking', () => {
  test('after renewal the popup asks what happened and records it', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const add = (serviceName: string, days: number, choice?: 'keep' | 'cancel') =>
      page.evaluate(
        async ({ serviceName, renewalDate, choice }) => {
          const r = (await chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName, renewalDate, source: 'manual', price: { amount: 149, currency: 'INR' } } })) as { trial: { id: string } };
          if (choice) await chrome.runtime.sendMessage({ type: 'trial:decide', id: r.trial.id, choice });
        },
        { serviceName, renewalDate: isoIn(days), choice },
      );
    await add('Renewed Kept', -2, 'keep');
    await add('Renewed Oops', -5);
    await add('Upcoming', 10);

    const rows = page.getByRole('list', { name: 'Tracked trials' }).locator(':scope > li');
    const oops = rows.filter({ hasText: 'Renewed Oops' });
    await expect(oops.getByRole('group', { name: 'Renewed. What happened?' })).toBeVisible();
    await expect(rows.filter({ hasText: 'Upcoming' }).getByRole('group')).toHaveCount(0);

    await oops.getByRole('button', { name: 'Charged by mistake' }).click();
    await expect(oops).toContainText('Charged by mistake');
    await expect(oops.getByRole('button', { name: 'Cancel and revoke the mandate now' })).toBeVisible();

    await rows.filter({ hasText: 'Renewed Kept' }).getByRole('button', { name: 'Kept', exact: true }).click();
    await expect(page.getByTestId('metrics')).toHaveText('3 tracked · 1 kept · 1 charged by mistake');

    // Finished trials move to the bottom.
    await expect(rows.nth(0)).toContainText('Upcoming');

    const trials = await storedTrials(context);
    expect(trials.find((t) => t.serviceName === 'Renewed Oops')!.outcome?.kind).toBe('mistake');
    expect(trials.find((t) => t.serviceName === 'Renewed Kept')!.outcome?.kind).toBe('kept');
  });

  test('decision page after renewal asks for the outcome and helps after a mistaken charge', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const res = await page.evaluate((renewalDate) =>
      chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName: 'StreamPlus', renewalDate, source: 'manual', mandateMax: { amount: 2000, currency: 'INR' } } }),
      isoIn(-1),
    );
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${(res as { trial: { id: string } }).trial.id}`);
    const outcome = page.getByRole('region', { name: 'Outcome' });
    await expect(outcome).toContainText('What happened?');
    await expect(page.getByRole('button', { name: 'Keep it' })).toHaveCount(0);
    await outcome.getByRole('button', { name: 'Charged by mistake' }).click();
    await expect(page.getByTestId('mistake-help')).toContainText('ask StreamPlus for a refund');
    await expect(page.getByRole('region', { name: 'Cancel guide' })).toBeVisible();
  });
});

test('renewed trials no longer offer Decide', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate((renewalDate) => chrome.runtime.sendMessage({ type: 'trial:add', input: { serviceName: 'Old', renewalDate, source: 'manual' } }), isoIn(-3));
  const row = page.getByRole('list', { name: 'Tracked trials' }).locator(':scope > li').first();
  await expect(row).toContainText('Renewed');
  await expect(row.getByRole('button', { name: 'Decide' })).toHaveCount(0);
});
