import { test, expect, fixtureUrl, banner } from './fixtures';

test.describe('checkout banner in Chromium', () => {
  test('shows plain-words mandate terms on a Razorpay subscription checkout', async ({ context, extensionId }) => {
    expect(extensionId).toBeTruthy();
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-subscription.html'));
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toContainText('This sets up AutoPay of up to ₹2,000 a month, valid until 31 Dec 2031, not ₹149.');
    await expect(banner(page).locator('[data-warning="mandateHigh"]')).toBeVisible();

    // Never blocks the payment: the pay button still receives clicks, even on a narrow window.
    await page.locator('form button').click({ trial: true });
    await page.setViewportSize({ width: 800, height: 560 });
    await page.locator('form button').click({ trial: true, timeout: 2000 });
    // Dismiss removes it.
    await banner(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.locator('lapse-banner')).toHaveCount(0);
  });

  test('shows nothing on a one-time payment', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-onetime.html'));
    await page.waitForTimeout(1500);
    await expect(page.locator('lapse-banner')).toHaveCount(0);
  });

  test('asks at medium confidence when terms are collapsed', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.stripe.com', 'stripe-collapsed.html'));
    await expect(banner(page)).toContainText('Looks like a trial. Track it?');
  });

  test('does not run on pages outside the listed payment domains', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://padhoplus.example.in', 'text-hindi.html'));
    await page.waitForTimeout(1500);
    await expect(page.locator('lapse-banner')).toHaveCount(0);
  });

  test('detects terms that render after load (SPA checkout)', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(fixtureUrl('https://checkout.razorpay.com', 'razorpay-onetime.html'));
    await page.evaluate(() => {
      document.body.innerHTML =
        '<h1 data-testid="merchant-name">LateFlix</h1><p>Free for 7 days, then ₹199/month. Auto-renews. UPI AutoPay.</p>';
    });
    await expect(banner(page)).toContainText('AutoPay', { timeout: 5000 });
  });
});
