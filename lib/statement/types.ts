import type { Frequency, Money } from '@/lib/types';

/** A text run from the PDF, with its position (PDF points; y grows upward). */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

/** Items that sit on the same line of one page, left to right. */
export interface Row {
  page: number;
  y: number;
  items: TextItem[];
}

export interface Transaction {
  /** YYYY-MM-DD */
  date: string;
  description: string;
  amount: number;
  type: 'debit' | 'credit';
}

export interface RecurringDebit {
  /** Grouping key derived from the narration, e.g. "NETFLIX". */
  key: string;
  name: string;
  amount: Money;
  frequency?: Frequency;
  /** Dates of each matching debit (YYYY-MM-DD). */
  dates: string[];
  /** Next expected debit, on or after today (YYYY-MM-DD). */
  nextDate: string;
  /** Narration mentions AutoPay, NACH, ACH, SI or a mandate. */
  mandate: boolean;
  /** high: 3+ regular debits; medium: 2 regular debits; low: one AutoPay debit. */
  confidence: 'high' | 'medium' | 'low';
  cancelUrl?: string;
}
