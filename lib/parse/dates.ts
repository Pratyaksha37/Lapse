import * as chrono from 'chrono-node';
import type { Frequency } from '@/lib/types';

/** Local calendar date as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parses YYYY-MM-DD as a local date at the given hour. */
export function fromISODate(iso: string, hour = 0, minute = 0): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1, hour, minute, 0, 0);
}

export function isISODate(s: unknown): s is string {
  // Round-trip so impossible dates like 2026-13-45 (which JS rolls over) are rejected.
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISODate(fromISODate(s)) === s;
}

/**
 * Parses a date as Indian pages write them: "31 Dec 2031", "20/01/2027"
 * (day first), "December 27, 2026", "Nov 4". Dates without a year are taken as
 * the next occurrence. A bare year ("valid until 2031") means 31 December.
 */
export function parseDate(text: string | undefined, ref: Date): string | undefined {
  if (!text) return undefined;
  const parsed = chrono.en.GB.parseDate(text, ref, { forwardDate: true });
  if (parsed) return toISODate(parsed);
  const year = text.match(/\b(20\d{2})\b/);
  if (year) return `${year[1]}-12-31`;
  return undefined;
}

export type PeriodUnit = 'day' | 'week' | 'month' | 'year';
export interface Period {
  n: number;
  unit: PeriodUnit;
}

const WORD_NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, six: 6, twelve: 12 };
const UNIT_RE = String.raw`(days?|weeks?|months?|years?|दिन|दिनों|हफ़्ते|हफ्ते|महीने|महीनों|महीना|माह|साल)`;
const N_RE = String.raw`(\d+|a|an|one|two|three|six|twelve)`;

function toUnit(raw: string): PeriodUnit {
  const u = raw.toLowerCase();
  if (u.startsWith('day') || u.startsWith('दिन')) return 'day';
  if (u.startsWith('week') || u.startsWith('हफ')) return 'week';
  if (u.startsWith('year') || u === 'साल') return 'year';
  return 'month';
}

function toN(raw: string): number {
  return WORD_NUM[raw.toLowerCase()] ?? Number(raw);
}

/** Finds the length of a free period: "free for 12 months", "7-day free trial", "7 दिन मुफ़्त". */
export function parseTrialLength(text: string): Period | undefined {
  const patterns: RegExp[] = [
    new RegExp(String.raw`\bfree\s+(?:trial\s+)?for\s+(?:the\s+first\s+)?${N_RE}\s*${UNIT_RE}`, 'i'),
    new RegExp(String.raw`\b${N_RE}[\s-]*${UNIT_RE}\s+(?:of\s+\w+\s+)?free\b`, 'i'),
    new RegExp(String.raw`\b${N_RE}[\s-]*${UNIT_RE}\s+(?:free\s+)?trial\b`, 'i'),
    new RegExp(String.raw`\btrial\s+(?:period\s+)?(?:of|for)\s+${N_RE}\s*${UNIT_RE}`, 'i'),
    new RegExp(String.raw`(\d+)\s*${UNIT_RE}\s*(?:के\s*लिए\s*|तक\s*)?(?:मुफ़्त|मुफ्त|फ्री|निःशुल्क)`),
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1] && m[2]) {
      const n = toN(m[1]);
      if (n > 0 && n <= 1000) return { n, unit: toUnit(m[2]) };
    }
  }
  const first = text.match(/\bfirst\s+(\d+\s+)?(month|year|week)s?\s+(?:is\s+|are\s+)?free\b/i);
  if (first?.[2]) return { n: first[1] ? Number(first[1]) : 1, unit: toUnit(first[2]) };
  return undefined;
}

/** Adds a period to a local date (calendar months, so "12 months" lands on the same day). */
export function addPeriod(start: Date, p: Period): Date {
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  if (p.unit === 'day') d.setDate(d.getDate() + p.n);
  else if (p.unit === 'week') d.setDate(d.getDate() + 7 * p.n);
  else if (p.unit === 'month') d.setMonth(d.getMonth() + p.n);
  else d.setFullYear(d.getFullYear() + p.n);
  return d;
}

/** Whole local days from `from` to the date `iso` (negative if past). */
export function daysUntil(iso: string, from: Date): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = fromISODate(iso);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

export function parseFrequency(text: string | undefined): Frequency | undefined {
  if (!text) return undefined;
  if (/\bquarter(?:ly)?\b|every\s+3\s+months|त्रैमासिक/i.test(text)) return 'quarterly';
  if (/\b(?:monthly|per\s+month|a\s+month|every\s+month|\/\s?(?:mo|month)\b)|प्रति\s*(?:माह|महीना)|हर\s*महीने|मासिक/i.test(text)) {
    return 'monthly';
  }
  if (/\b(?:yearly|annual(?:ly)?|per\s+(?:year|annum)|a\s+year|every\s+year|\/\s?(?:yr|year)\b)|प्रति\s*(?:वर्ष|साल)|वार्षिक/i.test(text)) {
    return 'yearly';
  }
  if (/\b(?:weekly|per\s+week|a\s+week|every\s+week|\/\s?(?:wk|week)\b)|साप्ताहिक/i.test(text)) return 'weekly';
  return undefined;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "4 Nov 2026" (or "4 Nov" when `omitYear`). */
export function formatDate(iso: string, omitYear = false): string {
  const d = fromISODate(iso);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return omitYear ? base : `${base} ${d.getFullYear()}`;
}
