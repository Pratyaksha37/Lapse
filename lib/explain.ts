// Turns extracted terms into plain, neutral words for the checkout banner.
import type { ConfidenceLevel, ExtractedTerms, Frequency, Money } from './types';
import { formatMoney, formatMoneyWithInr } from './parse/money';
import { formatDate } from './parse/dates';

export const PER: Record<Frequency, string> = {
  weekly: 'a week',
  monthly: 'a month',
  quarterly: 'every 3 months',
  yearly: 'a year',
};

export function priceText(m: Money, f?: Frequency): string {
  return f ? `${formatMoneyWithInr(m)} ${PER[f]}` : formatMoneyWithInr(m);
}

export interface Explanation {
  headline: string;
  lines: string[];
  /** Things to highlight, e.g. a mandate far above the trial price. */
  warnings: { kind: 'mandateHigh' | 'nonRevocable' | 'cancelEndsFree'; text: string }[];
}

function freeLine(t: ExtractedTerms): string | undefined {
  if (t.renewalDate && t.trialDays) return `Free until ${formatDate(t.renewalDate)} (${t.trialDays} days).`;
  if (t.renewalDate) return `First charge on ${formatDate(t.renewalDate)}.`;
  return undefined;
}

export function explainTerms(t: ExtractedTerms, level: ConfidenceLevel): Explanation {
  const lines: string[] = [];
  const warnings: Explanation['warnings'] = [];
  const price = t.priceAfter ? priceText(t.priceAfter, t.frequency) : undefined;
  const mandateAbovePrice =
    t.mandateMax && t.priceAfter && (t.mandateMax.approxInr ?? t.mandateMax.amount) > (t.priceAfter.approxInr ?? t.priceAfter.amount);

  let headline: string;
  if (level === 'medium') {
    headline = 'Looks like a trial. Track it?';
  } else if (t.isMandate && t.mandateMax) {
    const per = t.frequency ? ` ${PER[t.frequency]}` : '';
    const valid = t.mandateValidUntil ? `, valid until ${formatDate(t.mandateValidUntil)}` : '';
    const not = mandateAbovePrice && t.priceAfter ? `, not ${formatMoney(t.priceAfter)}` : '';
    headline = `This sets up AutoPay of up to ${formatMoney(t.mandateMax)}${per}${valid}${not}.`;
  } else if (t.isMandate) {
    headline = price ? `This sets up AutoPay for ${price}.` : 'This sets up AutoPay for a recurring payment.';
  } else if (t.trialDays && price) {
    headline = `Free for ${t.trialDays} days, then ${price}.`;
  } else if (price) {
    headline = `This turns into a paid plan: ${price}.`;
  } else {
    headline = 'This free trial turns into a paid plan.';
  }

  const free = freeLine(t);
  if (free) lines.push(free);
  if (price && !headline.includes(price)) lines.push(`Then ${price}.`);
  if (t.autoRenews) lines.push('Renews automatically unless you cancel.');

  if (mandateAbovePrice && t.mandateMax) {
    warnings.push({
      kind: 'mandateHigh',
      text: `The AutoPay limit (${formatMoney(t.mandateMax)}) is higher than the plan price. The merchant can debit up to that amount${
        t.mandateValidUntil ? ` until ${formatDate(t.mandateValidUntil)}` : ''
      }.`,
    });
  }
  if (t.cancelEndsFreePeriod) {
    warnings.push({
      kind: 'cancelEndsFree',
      text: `Cancelling during the free period ends it immediately. The best time to decide is just before it renews${
        t.renewalDate ? ` on ${formatDate(t.renewalDate)}` : ''
      }; Lapse will remind you 3 days before.`,
    });
  }
  if (t.nonRevocable) {
    warnings.push({
      kind: 'nonRevocable',
      text: 'This looks like a loan or repayment mandate. These usually cannot be cancelled from a UPI app; you would need to ask the merchant.',
    });
  }
  return { headline, lines, warnings };
}
