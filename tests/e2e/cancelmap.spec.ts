import { test, expect, storedTrials } from './fixtures';

test.describe('shared cancel map (stubbed)', () => {
  test('rate cancelling, opt in to share, inspect and delete the queue', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const res = await page.evaluate(() =>
      chrome.runtime.sendMessage({
        type: 'trial:add',
        input: { serviceName: 'Netflix', renewalDate: '2099-01-10', source: 'manual', cancelUrl: 'https://www.netflix.com/cancelplan?acct=42' },
      }),
    );
    const id = (res as { trial: { id: string } }).trial.id;
    await page.goto(`chrome-extension://${extensionId}/guide.html?id=${id}&action=cancel`);
    await expect(page.getByRole('group', { name: 'How hard was cancelling?' })).toHaveCount(0);
    await page.getByRole('button', { name: 'I’ve cancelled it' }).click();

    const form = page.getByRole('group', { name: 'How hard was cancelling?' });
    await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
    await form.getByRole('radio', { name: 'Hard' }).click();
    await form.locator('input[name="steps"]').fill('Hidden in Account. Email me: me@example.com');
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('feedback-done')).toContainText('as hard, and it is queued for the shared cancel map');
    expect((await storedTrials(context))[0]!.cancelFeedback?.difficulty).toBe('hard');

    await page.goto(`chrome-extension://${extensionId}/options.html`);
    const map = page.getByRole('region', { name: 'Shared cancel map' });
    await expect(map.getByRole('note')).toContainText('not live yet, so nothing is sent');
    await expect(map.getByRole('checkbox')).toBeChecked();
    await expect(map).toContainText('1 report waiting.');
    await map.getByRole('button', { name: 'Show exactly what would be sent' }).click();
    const json = JSON.parse((await page.getByTestId('outbox').textContent())!);
    expect(json).toEqual([
      expect.objectContaining({ service: 'Netflix', cancelPage: 'https://www.netflix.com/cancelplan', difficulty: 'hard', steps: 'Hidden in Account. Email me: [email]' }),
    ]);
    expect(JSON.stringify(json)).not.toMatch(/acct|example\.com|2099|[0-9a-f]{8}-/);

    // Opting out deletes queued reports.
    await map.getByRole('checkbox').uncheck();
    await expect(map).toContainText('0 reports waiting.');
  });

  test('popup links to settings', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    const [opened] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Settings' }).click()]);
    await expect(opened).toHaveURL(/options\.html$/);
  });
});
