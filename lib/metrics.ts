// On-device metrics: missed renewals, prompt response and outcomes. Nothing
// leaves the device; they feed the popup summary, the export and, later, the
// yearly recap.
import type { Money, Trial } from './types';
import { renewalEnd } from './reminders';

export interface Metrics {
  tracked: number;
  detected: number;
  manual: number;
  /** Found in a bank statement. */
  fromStatement: number;
  /** Detected trials whose details the user corrected before saving. */
  detectedEdited: number;
  /** Trials past renewal with no decision made: the failure Lapse exists to prevent. */
  renewedUndecided: number;
  /** Trials past renewal. */
  renewed: number;
  /** Decision prompts shown, and those answered within 48 hours of the first. */
  prompted: number;
  answeredWithin48h: number;
  outcomes: { kept: number; cancelled: number; mistake: number };
  /** One billing period of every cancelled trial, in approximate INR: money not spent. */
  savedPerPeriodInr: number;
}

const H48 = 48 * 60 * 60 * 1000;

function inr(m: Money | undefined): number {
  if (!m) return 0;
  return m.currency === 'INR' ? m.amount : (m.approxInr ?? 0);
}

export function computeMetrics(trials: Trial[], now: Date = new Date()): Metrics {
  const m: Metrics = {
    tracked: trials.length,
    detected: 0,
    manual: 0,
    fromStatement: 0,
    detectedEdited: 0,
    renewedUndecided: 0,
    renewed: 0,
    prompted: 0,
    answeredWithin48h: 0,
    outcomes: { kept: 0, cancelled: 0, mistake: 0 },
    savedPerPeriodInr: 0,
  };
  for (const t of trials) {
    if (t.source === 'detected') {
      m.detected++;
      if (t.editedFields?.length) m.detectedEdited++;
    } else if (t.source === 'statement') m.fromStatement++;
    else m.manual++;

    const end = renewalEnd(t.renewalDate).getTime();
    if (now.getTime() > end) {
      m.renewed++;
      if (!t.decision || Date.parse(t.decision.at) > end) m.renewedUndecided++;
    }
    if (t.reminders.first) {
      m.prompted++;
      if (t.decision && Date.parse(t.decision.at) - Date.parse(t.reminders.first) <= H48) m.answeredWithin48h++;
    }
    if (t.outcome) m.outcomes[t.outcome.kind]++;
    if (t.outcome?.kind === 'cancelled' || (!t.outcome && t.decision?.choice === 'cancel')) m.savedPerPeriodInr += inr(t.price);
  }
  m.savedPerPeriodInr = Math.round(m.savedPerPeriodInr);
  return m;
}

/** "5 tracked · 2 kept · 2 cancelled · 1 charged by mistake" */
export function metricsSummary(m: Metrics): string {
  const parts = [`${m.tracked} tracked`];
  if (m.outcomes.kept) parts.push(`${m.outcomes.kept} kept`);
  if (m.outcomes.cancelled) parts.push(`${m.outcomes.cancelled} cancelled`);
  if (m.outcomes.mistake) parts.push(`${m.outcomes.mistake} charged by mistake`);
  return parts.join(' · ');
}
