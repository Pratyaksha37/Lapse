import { readFileSync } from 'node:fs';
import { test, expect, fixtureUrl, banner } from './fixtures';

const isoIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};

test.describe('calendar backup', () => {
  test('after tracking at checkout, offers Google Calendar and an .ics download', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-chatgpt.html'));
    await banner(page).getByRole('button', { name: 'Track this trial' }).click();
    await banner(page).getByRole('button', { name: 'Save' }).click();
    const links = banner(page).getByTestId('calendar-links');
    await expect(links).toContainText('add it to your calendar');
    const google = await links.getByRole('link', { name: 'Google Calendar' }).getAttribute('href');
    expect(google).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Decide%3A\+keep\+OpenAI%3F/);

    const [download] = await Promise.all([page.waitForEvent('download'), links.getByRole('button', { name: '.ics file' }).click()]);
    expect(download.suggestedFilename()).toBe('lapse-openai.ics');
    const ics = readFileSync((await download.path())!, 'utf8');
    expect(ics).toContain('SUMMARY:Decide: keep OpenAI?');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  test('popup offers per-trial links and one .ics for all upcoming reminders', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    for (const [serviceName, days] of [['Spotify', 20], ['Netflix', 40]] as const) {
      await page.evaluate((i) => chrome.runtime.sendMessage({ type: 'trial:add', input: { ...i, source: 'manual' } }), {
        serviceName,
        renewalDate: isoIn(days),
      });
    }
    await expect(page.getByTestId('calendar-links')).toHaveCount(2);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Calendar (.ics)' }).click()]);
    expect(download.suggestedFilename()).toBe('lapse-trials.ics');
    const ics = readFileSync((await download.path())!, 'utf8');
    expect(ics).toContain('Spotify');
    expect(ics).toContain('Netflix');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
  });
});
