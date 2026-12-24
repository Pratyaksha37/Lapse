// Turns positioned PDF text into transactions. Bank layouts differ, so
// three strategies are tried in order: table columns found in a header row,
// then Dr/Cr markers, then "first amount on the line" with credit keywords.
import type { Row, TextItem, Transaction } from './types';

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

const DATE_RE =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$|^(\d{1,2})[\s-]([A-Za-z]{3,4})[\s,-]+(\d{2}|\d{4})$/;
const AMOUNT_RE = /^(\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?:\s?(Dr|Cr))?$/i;

function year(y: string): number {
  const n = Number(y);
  return y.length === 2 ? 2000 + n : n;
}

/** Day-first dates as Indian banks print them: 05/08/26, 05-08-2026, 5 Aug 2026, 05-Aug-26. */
export function parseStatementDate(text: string): string | undefined {
  const m = text.trim().match(DATE_RE);
  if (!m) return undefined;
  const [d, mo, y] = m[1] ? [Number(m[1]), Number(m[2]), year(m[3]!)] : [Number(m[4]), MONTHS[m[5]!.toLowerCase()] ?? 0, year(m[6]!)];
  if (!mo || mo > 12 || d < 1 || d > 31) return undefined;
  const date = new Date(y, mo - 1, d, 12);
  if (date.getMonth() !== mo - 1) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseAmount(text: string): { amount: number; marker?: 'debit' | 'credit' } | undefined {
  const m = text.trim().match(AMOUNT_RE);
  if (!m) return undefined;
  const amount = Number(text.replace(/,|\s?(dr|cr)$/gi, '').trim());
  const marker = m[2] ? (m[2].toLowerCase() === 'dr' ? 'debit' : 'credit') : undefined;
  return { amount, marker };
}

/** Groups text items into lines per page, merging runs split by spacing. */
export function toRows(items: (TextItem & { page: number })[], tolerance = 2): Row[] {
  const rows: Row[] = [];
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  for (const it of sorted) {
    const row = rows.find((r) => r.page === it.page && Math.abs(r.y - it.y) <= tolerance);
    if (row) row.items.push(it);
    else rows.push({ page: it.page, y: it.y, items: [it] });
  }
  for (const r of rows) r.items.sort((a, b) => a.x - b.x);
  return rows;
}

const LEAD_DATE_RE = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}[\s-][A-Za-z]{3,4}[\s,-]+\d{2,4})\s+/;
const INLINE_AMOUNT_RE = /(?<![\d,.])(\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?:\s(?:Dr|Cr)\b)?/gi;

/**
 * Splits one text run into cells. pdf.js often hands over a whole line as one
 * run with spacing collapsed ("05-06-2026 NETFLIX 199.00 Dr 41,200.00"), so
 * the leading date and every amount become their own cells.
 */
function splitRun(it: TextItem): TextItem[] {
  const str = it.str.trim();
  const at = (idx: number, text: string): TextItem => ({ ...it, str: text.trim(), x: it.x + (it.width * idx) / Math.max(1, it.str.length) });
  const date = str.match(LEAD_DATE_RE);
  const amounts = [...str.matchAll(INLINE_AMOUNT_RE)];
  if (!date || !amounts.length) return [{ ...it, str }];
  const out = [at(0, date[1]!)];
  let cursor = date[0].length;
  for (const m of amounts) {
    if (m.index! < cursor) continue;
    const between = str.slice(cursor, m.index).trim();
    if (between) out.push(at(cursor, between));
    out.push(at(m.index!, m[0]));
    cursor = m.index! + m[0].length;
  }
  const rest = str.slice(cursor).trim();
  if (rest) out.push(at(cursor, rest));
  return out;
}

/** The row's cells, left to right. */
function cells(row: Row): TextItem[] {
  const out: TextItem[] = [];
  for (const it of row.items) out.push(...splitRun(it));
  // Join a trailing "Dr"/"Cr" cell onto the amount before it.
  const merged: TextItem[] = [];
  for (const c of out.filter((c) => c.str)) {
    const prev = merged[merged.length - 1];
    if (prev && /^(dr|cr)$/i.test(c.str) && AMOUNT_RE.test(prev.str)) prev.str = `${prev.str} ${c.str}`;
    else merged.push(c);
  }
  return merged;
}

interface Columns {
  debit: number;
  credit: number;
  balance?: number;
}

function findColumns(row: Row): Columns | undefined {
  const cs = cells(row);
  const find = (re: RegExp) => cs.find((c) => re.test(c.str));
  const debit = find(/^(withdrawal|debit|dr\.?)\b/i);
  const credit = find(/^(deposit|credit|cr\.?)\b/i);
  if (!debit || !credit) return undefined;
  const balance = find(/balance/i);
  return { debit: debit.x, credit: credit.x, balance: balance?.x };
}

const CREDIT_WORDS = /\b(salary|refund|cashback|interest|reversal|cash deposit|by transfer|neft cr|imps cr|credited)\b/i;

/** Extracts dated transactions from statement rows. */
export function parseTransactions(rows: Row[]): Transaction[] {
  const txns: Transaction[] = [];
  let columns: Columns | undefined;
  let last: Transaction | undefined;
  let lastRow: Row | undefined;
  let descX = 0;

  for (const row of rows) {
    const header = findColumns(row);
    if (header) {
      columns = header;
      last = undefined;
      continue;
    }
    const cs = cells(row);
    const date = cs[0] ? parseStatementDate(cs[0].str) : undefined;
    const amounts = cs.map((c) => ({ c, a: parseAmount(c.str) })).filter((x) => x.a);

    if (!date) {
      // A wrapped narration line, just below and in the same column, belongs to the transaction above.
      const prev = lastRow;
      if (last && prev && row.page === prev.page && amounts.length === 0 && Math.abs(prev.y - row.y) <= 16 && Math.abs(cs[0]!.x - descX) <= 12) {
        const text = cs.map((c) => c.str).join(' ');
        if (text.length < 120) last.description = `${last.description} ${text}`.trim();
        lastRow = row;
      }
      continue;
    }
    if (!amounts.length) continue;

    let amount: number | undefined;
    let type: Transaction['type'] | undefined;
    if (columns) {
      const cols = columns;
      for (const { c, a } of amounts) {
        const dist = (x: number | undefined) => (x === undefined ? Infinity : Math.abs(c.x - x));
        const nearest = [
          ['debit', dist(cols.debit)],
          ['credit', dist(cols.credit)],
          ['balance', dist(cols.balance)],
        ].sort((p, q) => (p[1] as number) - (q[1] as number))[0]![0];
        if (nearest !== 'balance' && amount === undefined) {
          amount = a!.amount;
          type = nearest as Transaction['type'];
        }
      }
    }
    if (amount === undefined) {
      const marked = amounts.find((x) => x.a!.marker);
      const first = marked ?? amounts[0]!;
      amount = first.a!.amount;
      type = first.a!.marker;
    }
    const descCells = cs.filter((c, i) => i > 0 && !parseAmount(c.str) && !parseStatementDate(c.str));
    const description = descCells
      .map((c) => c.str)
      .join(' ')
      .trim();
    if (!type) type = CREDIT_WORDS.test(description) ? 'credit' : 'debit';
    if (!amount) continue;
    last = { date, description, amount, type };
    lastRow = row;
    descX = descCells[0]?.x ?? 0;
    txns.push(last);
  }
  return txns;
}
