// Shared data model for the content script, service worker, popup and guide page.

export type Currency = 'INR' | 'USD';

export interface Money {
  amount: number;
  currency: Currency;
  /** Present when the amount is not in INR: an approximate INR value. */
  approxInr?: number;
}

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

/** Terms read from a checkout page. Every field is optional: pages state terms unevenly. */
export interface ExtractedTerms {
  serviceName?: string;
  /** Length of the free period in days. */
  trialDays?: number;
  /** Renewal / first charge date stated on the page, as YYYY-MM-DD. */
  renewalDate?: string;
  /** What will be charged after the trial. */
  priceAfter?: Money;
  frequency?: Frequency;
  /** Maximum a UPI AutoPay / card e-mandate allows the merchant to debit. */
  mandateMax?: Money;
  /** Date the mandate stays valid until, as YYYY-MM-DD. */
  mandateValidUntil?: string;
  /** The page says the charge recurs automatically (auto-renew, AutoPay, mandate). */
  autoRenews?: boolean;
  /** The page sets up a UPI AutoPay or card e-mandate. */
  isMandate?: boolean;
  /** Cancelling early ends the free period immediately. */
  cancelEndsFreePeriod?: boolean;
  /** The mandate is for a loan or debt collection and cannot be revoked from a UPI app. */
  nonRevocable?: boolean;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface Detection {
  /** Adapter id, e.g. "razorpay", or "text" for the generic text rules. */
  provider: string;
  adapterVersion: number;
  score: number;
  level: ConfidenceLevel;
  /** Human-readable reasons the detector fired, for debugging and tests. */
  signals: string[];
  terms: ExtractedTerms;
  url: string;
  detectedAt: string;
}

export type Decision = 'keep' | 'cancel';

/** What actually happened at renewal. */
export type Outcome = 'kept' | 'cancelled' | 'mistake';

export interface Trial {
  id: string;
  serviceName: string;
  /** Date the trial renews into a paid plan, as YYYY-MM-DD in the user's local calendar. */
  renewalDate: string;
  price?: Money;
  frequency?: Frequency;
  mandateMax?: Money;
  mandateValidUntil?: string;
  cancelUrl?: string;
  cancelEndsFreePeriod?: boolean;
  nonRevocable?: boolean;
  source: 'detected' | 'manual' | 'statement';
  /** Page the trial was detected on, if any. */
  sourceUrl?: string;
  createdAt: string;
  updatedAt: string;
  decision?: { choice: Decision; at: string };
  /** When each decision prompt was shown (ISO instants). */
  reminders: { first?: string; final?: string };
  /** User has finished revoking the mandate after cancelling. */
  mandateRevoked?: boolean;
  /** Detected fields the user corrected before saving (logged to improve rules). */
  editedFields?: string[];
  /** The service's own site, e.g. "chatgpt.com", used for usage counts. */
  serviceDomain?: string;
  /** The user opted in to counting visits to `serviceDomain` on this device. */
  usageTracking?: boolean;
  /** Local dates (YYYY-MM-DD) the service's site was visited during the trial. Dates only, no URLs. */
  usageDays?: string[];
  /** Marked by the user after renewal: kept, cancelled, or charged by mistake. */
  outcome?: { kind: Outcome; at: string };
  /** The user's rating of how hard cancelling was. */
  cancelFeedback?: CancelFeedback;
}

/** Fields the user can supply when tracking or adding a trial. */
export type TrialInput = Pick<
  Trial,
  | 'serviceName'
  | 'renewalDate'
  | 'price'
  | 'frequency'
  | 'mandateMax'
  | 'mandateValidUntil'
  | 'cancelUrl'
  | 'cancelEndsFreePeriod'
  | 'nonRevocable'
  | 'source'
  | 'sourceUrl'
  | 'editedFields'
  | 'serviceDomain'
>;

export type UpiAppId = 'gpay' | 'phonepe' | 'paytm' | 'bhim';

export interface Settings {
  upiApp?: UpiAppId;
  /** Opted in to sharing anonymous cancel reports with the shared cancel map. */
  shareCancelMap?: boolean;
}

export type Difficulty = 'easy' | 'ok' | 'hard';

/** How cancelling went, as the user rated it. Kept on the trial. */
export interface CancelFeedback {
  difficulty: Difficulty;
  steps?: string;
  at: string;
}
