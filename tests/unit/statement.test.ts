// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractItems, type PdfJs } from '@/lib/statement/pdf';
import { parseAmount, parseStatementDate, parseTransactions, toRows } from '@/lib/statement/parse';
import { findRecurring, inputFromRecurring, merchantKey, preselect } from '@/lib/statement/recurring';

const NOW = new Date('2026-12-20T10:00:00+05:30');
const load = async (file: string) => {
  const data = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'statements', file));
  return parseTransactions(toRows(await extractItems(pdfjs as unknown as PdfJs, new Uint8Array(data))));
};

describe('statement primitives', () => {
  it.each([
    ['05/08/26', '2026-08-05'],
    ['05-08-2026', '2026-08-05'],
    ['5 Aug 2026', '2026-08-05'],
    ['05-Aug-26', '2026-08-05'],
    ['31/02/2026', undefined],
    ['Date', undefined],
  ])('date %s → %s', (s, iso) => {
    expect(parseStatementDate(s)).toBe(iso);
  });

  it.each([
    ['1,00,000.00', 100000, undefined],
    ['199.00', 199, undefined],
    ['299.00 Dr', 299, 'debit'],
    ['5,000.00 Cr', 5000, 'credit'],
    ['1234', undefined, undefined],
  ])('amount %s', (s, amount, marker) => {
    const a = parseAmount(s);
    expect(a?.amount).toBe(amount);
    expect(a?.marker).toBe(marker);
  });

  it.each([
    ['UPI-NETFLIX-NETFLIXUPI@HDFCBANK-AUTOPAY-621700112233', 'NETFLIX'],
    ['ACH D- SPOTIFY INDIA-SI0012345', 'SPOTIFY'],
    ['IMPS-621512345678-RENT AUGUST-LANDLORD', 'RENT LANDLORD'],
    ['IMPS-624612345678-RENT SEPT-LANDLORD', 'RENT LANDLORD'],
    ['TO TRANSFER-UPI/DR/618812345678/ YOUTUBE PREMIUM/GOOGLEPLAY/AUTOPAY', 'YOUTUBE'],
  ])('merchant key %s → %s', (d, key) => {
    expect(merchantKey(d)).toBe(key);
  });
});

describe('reading statement PDFs on the device', () => {
  it('HDFC-style table across two pages: debits, credits and columns', async () => {
    const txns = await load('hdfc-style.pdf');
    expect(txns).toHaveLength(26);
    expect(txns[0]).toEqual({ date: '2026-08-01', description: expect.stringContaining('SALARY AUG'), amount: 85000, type: 'credit' });
    expect(txns[2]).toMatchObject({ date: '2026-08-05', amount: 199, type: 'debit' });
    expect(txns.find((t) => t.description.startsWith('REFUND'))).toMatchObject({ amount: 120, type: 'credit' });
  });

  it('HDFC-style: finds subscriptions, rent and a one-off AutoPay; ignores variable bills and credits', async () => {
    const found = findRecurring(await load('hdfc-style.pdf'), NOW);
    expect(found.map((r) => [r.name, r.amount.amount, r.frequency, r.nextDate, r.confidence, r.mandate])).toEqual([
      ['Rent Landlord', 15000, 'monthly', '2027-01-03', 'high', false],
      ['Netflix', 199, 'monthly', '2027-01-05', 'high', true],
      ['Spotify', 119, 'monthly', '2027-01-12', 'high', true],
      ['Fitlife Gym', 2999, 'quarterly', '2027-02-14', 'medium', true],
      ['ChatGPT', 399, undefined, '2027-01-04', 'low', true],
    ]);
    expect(found.find((r) => r.name === 'Netflix')!.cancelUrl).toBe('https://www.netflix.com/cancelplan');
    expect(found.filter(preselect).map((r) => r.name)).toEqual(['Netflix', 'Spotify', 'Fitlife Gym']);
    expect(inputFromRecurring(found[1]!)).toEqual({
      serviceName: 'Netflix',
      renewalDate: '2027-01-05',
      price: { amount: 199, currency: 'INR' },
      frequency: 'monthly',
      cancelUrl: 'https://www.netflix.com/cancelplan',
      source: 'statement',
    });
    expect(found.map((r) => r.name)).not.toContain('Bescom Electricity');
    expect(found.map((r) => r.name)).not.toContain('Swiggy');
  });

  it('SBI-style: joins wrapped narrations and finds YouTube Premium', async () => {
    const txns = await load('sbi-style.pdf');
    expect(txns).toHaveLength(9);
    expect(txns[1]!.description).toContain('YOUTUBE PREMIUM/GOOGLEPLAY/AUTOPAY');
    const found = findRecurring(txns, NOW);
    expect(found[0]).toMatchObject({ name: 'YouTube Premium', amount: { amount: 139 }, frequency: 'monthly', confidence: 'high', nextDate: '2027-01-07' });
    expect(found.find((r) => r.key === 'HDFCLIFE INSURANCE')).toMatchObject({ confidence: 'low', mandate: true });
    expect(found.map((r) => r.key)).not.toContain('ZOMATO');
  });

  it('no table header: uses Dr/Cr markers', async () => {
    const txns = await load('plain-drcr.pdf');
    expect(txns.map((t) => [t.amount, t.type])).toEqual([
      [299, 'debit'],
      [5000, 'credit'],
      [299, 'debit'],
      [1876.4, 'debit'],
      [299, 'debit'],
    ]);
    expect(findRecurring(txns, NOW)).toEqual([expect.objectContaining({ name: 'Jiohotstar', frequency: 'monthly', confidence: 'high' })]);
  });

  it('a PDF that is not a statement yields nothing', async () => {
    expect(await load('not-a-statement.pdf')).toEqual([]);
  });
});

describe('password-protected statements', () => {
  const data = () => new Uint8Array(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'statements', 'protected.pdf')));
  it('asks for the password, rejects a wrong one, and reads with the right one', async () => {
    await expect(extractItems(pdfjs as unknown as PdfJs, data())).rejects.toMatchObject({ name: 'PdfPasswordError', incorrect: false });
    await expect(extractItems(pdfjs as unknown as PdfJs, data(), 'wrong')).rejects.toMatchObject({ name: 'PdfPasswordError', incorrect: true });
    const txns = parseTransactions(toRows(await extractItems(pdfjs as unknown as PdfJs, data(), 'test1234')));
    expect(txns).toHaveLength(5);
  });
});
