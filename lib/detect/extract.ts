// Field extraction: service name, trial length or end date, price after
// trial, billing frequency and mandate maximum / validity, where shown.
import type { ExtractedTerms } from '@/lib/types';
import { findAllMoney, parseMoney } from '@/lib/parse/money';
import { addPeriod, daysUntil, parseDate, parseFrequency, parseTrialLength, toISODate } from '@/lib/parse/dates';
import type { Adapter } from './adapters';
import { runRules } from './rules';
import { visibleText } from './visibleText';

const LABEL_CANDIDATES = 'dt,th,td,span,label,div,li,p,strong,b,small';

/**
 * Reads the value next to a visible label, e.g. <dt>Max amount</dt><dd>₹2,000</dd>
 * or <td>Frequency</td><td>Monthly</td>. Returns the value's visible text.
 */
export function readLabeled(root: ParentNode, label: RegExp | undefined): string | undefined {
  if (!label) return undefined;
  for (const el of Array.from(root.querySelectorAll(LABEL_CANDIDATES))) {
    if (el.children.length > 0) continue;
    const own = visibleText(el).replace(/[:：]\s*$/, '').trim();
    if (!own || own.length > 40 || !label.test(own)) continue;
    let sib = el.nextElementSibling;
    while (sib) {
      const value = visibleText(sib).trim();
      if (value) return value;
      sib = sib.nextElementSibling;
    }
    const parentText = visibleText(el.parentElement).trim();
    const rest = parentText.slice(parentText.indexOf(own) + own.length).replace(/^[:：\s]+/, '').trim();
    if (rest) return rest;
  }
  return undefined;
}

const GENERIC_TITLES = /^(?:razorpay(?:\s+checkout)?|cashfree(?:\s+payments)?|phonepe|google\s+play|checkout|payment|stripe)$/i;

function cleanServiceName(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const name = raw
    .replace(/\s+/g, ' ')
    .replace(/^(?:try|subscribe\s+to|start)\s+/i, '')
    .replace(/\s*[|·–—-]\s*(?:razorpay|stripe|checkout|google play).*$/i, '')
    .trim();
  if (!name || name.length > 60 || GENERIC_TITLES.test(name)) return undefined;
  return name;
}

function serviceNameFrom(doc: Document, adapter: Adapter | undefined, url: string): string | undefined {
  for (const sel of adapter?.serviceSelectors ?? []) {
    const el = doc.querySelector(sel);
    const name = cleanServiceName(el ? visibleText(el) : undefined);
    if (name) return name;
  }
  const labeled = cleanServiceName(readLabeled(doc, adapter?.labels.serviceName));
  if (labeled) return labeled;
  const og = cleanServiceName(doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content'));
  if (og) return og;
  const title = cleanServiceName(doc.title);
  if (title && !adapter) return title;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (!adapter) return host;
  } catch {
    /* ignore */
  }
  return title;
}

const CUR = String.raw`(?:₹|rs\.?|inr|us\$|\$|usd)`;

/** "then ₹399/month", "फिर ₹199 प्रति माह", "₹129.00/month after trial". */
function priceAfterFromText(text: string) {
  const then = text.match(new RegExp(String.raw`(?:\bthen|\bafter\s+(?:the\s+)?(?:trial|free\s+period)[,:]?|फिर|उसके\s*बाद)\s*(${CUR}\s?[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s?(?:₹|inr|rupees))`, 'i'));
  if (then?.[1]) return parseMoney(then[1]);
  for (const line of text.split('\n')) {
    if (parseFrequency(line) && /\b(?:renew|recurring|per|\/)|प्रति/i.test(line)) {
      const nonZero = findAllMoney(line).find((m) => m.money.amount > 0);
      if (nonZero) return nonZero.money;
    }
  }
  return undefined;
}

function mandateMaxFromText(text: string) {
  const m = text.match(
    new RegExp(String.raw`(?:\bup\s*to|\bmax(?:imum)?\.?\s+(?:debit\s+)?(?:amount|limit)(?:\s+of)?|autopay\s+limit|अधिकतम(?:\s*राशि)?)[:\s]*(${CUR}\s?[\d,]+(?:\.\d{1,2})?)`, 'i'),
  );
  return m?.[1] ? parseMoney(m[1]) : undefined;
}

const DATE_WORDS = String.raw`([0-9]{1,2}[\s/.-][A-Za-z0-9]{1,9}[\s/.-][0-9]{2,4}|[A-Za-z]{3,9}\.?\s+[0-9]{1,2}(?:st|nd|rd|th)?(?:,?\s+[0-9]{4})?|[0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}(?:\s+[0-9]{4})?)`;

function renewalDateFromText(text: string, now: Date): string | undefined {
  const m = text.match(
    new RegExp(
      String.raw`\b(?:renews?\s+on|starting|trial\s+ends(?:\s+on)?|free\s+(?:period|trial)\s+ends(?:\s+on)?|first\s+(?:charge|debit|payment)(?:\s+date)?(?:\s+on)?|(?:will\s+be|you'?ll\s+be)\s+charged\s+on|billing\s+starts(?:\s+on)?)[:\s]+${DATE_WORDS}`,
      'i',
    ),
  );
  return m?.[1] ? parseDate(m[1], now) : undefined;
}

function validUntilFromText(text: string, now: Date): string | undefined {
  const m = text.match(new RegExp(String.raw`\b(?:valid\s+(?:till|until|upto)|expires\s+on)[:\s]+(${DATE_WORDS}|20\d{2})`, 'i'));
  return m?.[1] ? parseDate(m[1], now) : undefined;
}

const CANCEL_ENDS_FREE = [
  /\bcancel\w*\b[^.\n]{0,80}\b(?:free|trial)\b[^.\n]{0,60}\b(?:ends?|end|lose|losing|terminat\w*|stops?)\b[^.\n]{0,30}\bimmediately\b/i,
  /\b(?:free\s+(?:access|period|trial|benefits?))\s+(?:will\s+)?(?:ends?|stops?|be\s+lost)\s+immediately\b/i,
  /रद्द[^।\n]{0,60}मुफ़्त[^।\n]{0,40}तुरंत/,
];

/** Runs every extractor and fills derived fields (trial length ↔ renewal date). */
export function extractTerms(doc: Document, text: string, adapter: Adapter | undefined, now: Date): ExtractedTerms {
  const terms: ExtractedTerms = {};
  const labels = adapter?.labels ?? {};
  const hits = runRules(text);

  terms.serviceName = serviceNameFrom(doc, adapter, doc.URL || '');

  const labeledAmount = readLabeled(doc, labels.amount);
  terms.priceAfter = priceAfterFromText(text) ?? (labeledAmount ? parseMoney(labeledAmount) : undefined);
  if (terms.priceAfter && terms.priceAfter.amount === 0) delete terms.priceAfter;

  terms.frequency =
    parseFrequency(readLabeled(doc, labels.frequency)) ??
    parseFrequency(text.match(/(?:then|फिर)[^\n]{0,40}/i)?.[0]) ??
    parseFrequency(text);

  const labeledMax = readLabeled(doc, labels.mandateMax);
  terms.mandateMax = (labeledMax ? parseMoney(labeledMax) : undefined) ?? mandateMaxFromText(text);
  terms.mandateValidUntil = parseDate(readLabeled(doc, labels.validUntil), now) ?? validUntilFromText(text, now);

  const period = parseTrialLength(text);
  terms.renewalDate = parseDate(readLabeled(doc, labels.firstCharge), now) ?? renewalDateFromText(text, now);
  if (period && !terms.renewalDate) terms.renewalDate = toISODate(addPeriod(now, period));
  if (terms.renewalDate) {
    const days = daysUntil(terms.renewalDate, now);
    if (period || hits.trial.length) terms.trialDays = days > 0 ? days : undefined;
  }

  terms.isMandate = hits.mandate.length > 0 || Boolean(terms.mandateMax);
  terms.autoRenews = hits.renewal.length > 0 || terms.isMandate;
  terms.cancelEndsFreePeriod = CANCEL_ENDS_FREE.some((re) => re.test(text)) || undefined;
  terms.nonRevocable =
    (terms.isMandate && /\b(?:loan|emi|repayment|debt\s+collection)\b|ऋण|कर्ज/i.test(text)) || undefined;

  // Drop empty fields so callers can rely on `in` / truthiness.
  for (const key of Object.keys(terms) as (keyof ExtractedTerms)[]) {
    if (terms[key] === undefined || terms[key] === false) delete terms[key];
  }
  return terms;
}
