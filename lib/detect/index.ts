import type { ConfidenceLevel, Detection, ExtractedTerms } from '@/lib/types';
import { findAdapter, TEXT_ADAPTER, type Adapter } from './adapters';
import { runRules, type RuleHits } from './rules';
import { visibleText } from './visibleText';
import { extractTerms } from './extract';

export const HIGH_CONFIDENCE = 0.75;
export const MEDIUM_CONFIDENCE = 0.45;

export function levelFor(score: number): ConfidenceLevel {
  if (score >= HIGH_CONFIDENCE) return 'high';
  if (score >= MEDIUM_CONFIDENCE) return 'medium';
  return 'low';
}

export interface ScoreInput {
  hits: RuleHits;
  adapter?: Adapter;
  markerHits: number;
  terms: ExtractedTerms;
}

/**
 * Combines evidence into a 0..1 score. Wrong banners cost trust faster than
 * missed ones, so a page needs both a trial/mandate signal and a recurring
 * signal before it can reach high confidence.
 */
export function score({ hits, adapter, markerHits, terms }: ScoreInput): { score: number; signals: string[] } {
  const signals: string[] = [];
  let s = 0;

  const hasTrial = hits.trial.length > 0;
  const hasRenewal = hits.renewal.length > 0;
  const hasMandate = hits.mandate.length > 0;

  if (hasTrial) {
    s += 0.35;
    signals.push(`trial: ${hits.trial.join(', ')}`);
  }
  if (hasRenewal) {
    s += 0.3;
    signals.push(`renewal: ${hits.renewal.join(', ')}`);
  }
  if (hasMandate) {
    s += 0.3;
    signals.push(`mandate: ${hits.mandate.join(', ')}`);
  }
  if (hits.weakRenewal.length) {
    s += Math.min(0.2, 0.1 * hits.weakRenewal.length);
    signals.push(`hints: ${hits.weakRenewal.join(', ')}`);
  }
  if (adapter) {
    s += 0.1;
    signals.push(`provider: ${adapter.id}`);
    if (markerHits > 0) {
      s += Math.min(0.15, 0.05 * markerHits);
      signals.push(`markers: ${markerHits}`);
    }
  }
  if (terms.priceAfter) {
    s += 0.1;
    signals.push('field: price after');
  }
  if (terms.renewalDate || terms.trialDays) {
    s += 0.1;
    signals.push('field: renewal');
  }
  if (terms.mandateMax) {
    s += 0.05;
    signals.push('field: mandate max');
  }

  // Nothing that looks like a trial, renewal or mandate: show nothing.
  if (!hasTrial && !hasRenewal && !hasMandate) s = Math.min(s, 0.3);
  // A trial with no visible sign that it turns into a recurring charge: medium at
  // most on a known checkout (terms may be collapsed or in an image), and nothing
  // on other pages (an article that mentions "free trial" is not a checkout).
  else if (!hasRenewal && !hasMandate) s = Math.min(s, adapter ? 0.6 : 0.4);

  return { score: Math.round(Math.min(1, s) * 100) / 100, signals };
}

export interface DetectOptions {
  /** Defaults to now; injectable for tests. */
  now?: Date;
}

/** Runs all detection layers on a document and returns a scored detection. */
export function detect(doc: Document, url: string, opts: DetectOptions = {}): Detection {
  const now = opts.now ?? new Date();
  const adapter = findAdapter(url);
  const text = visibleText(doc.body);
  const hits = runRules(text);
  const markerHits = adapter ? adapter.markers.filter((m) => m.test(text)).length : 0;
  const terms = extractTerms(doc, text, adapter, now);
  const { score: value, signals } = score({ hits, adapter, markerHits, terms });

  return {
    provider: adapter?.id ?? TEXT_ADAPTER.id,
    adapterVersion: adapter?.version ?? TEXT_ADAPTER.version,
    score: value,
    level: levelFor(value),
    signals,
    terms,
    url,
    detectedAt: now.toISOString(),
  };
}
