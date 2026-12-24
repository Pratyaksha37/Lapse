import { describe, expect, it } from 'vitest';
import { UPI_APPS, upiGuide, NON_REVOCABLE } from '@/lib/upi';

describe('mandate-revoke steps', () => {
  it('covers GPay, PhonePe, Paytm and BHIM', () => {
    expect(UPI_APPS.map((a) => a.id)).toEqual(['gpay', 'phonepe', 'paytm', 'bhim']);
  });

  it.each(UPI_APPS)('$name has concrete steps naming the service', (app) => {
    const steps = app.steps('ChatGPT Go');
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.some((s) => s.includes('ChatGPT Go'))).toBe(true);
    expect(steps.at(-1)).toMatch(/cancel|revoke|deactivate/i);
    // Never ask for a PIN or OTP in the guide itself.
    expect(steps.join(' ')).not.toMatch(/\bPIN\b|OTP/);
  });

  it('looks up by id', () => {
    expect(upiGuide('bhim')?.name).toBe('BHIM');
    expect(upiGuide(undefined)).toBeUndefined();
  });

  it('is honest about mandates a UPI app cannot cancel', () => {
    expect(NON_REVOCABLE('QuickLoan')).toMatch(/cannot be cancelled from a UPI app.*Contact QuickLoan/);
  });
});
