import { render } from 'preact';
import { useState } from 'preact/hooks';
import type { Detection, Trial, TrialInput } from '@/lib/types';
import { explainTerms } from '@/lib/explain';
import { inputFromDetection, type ValidationErrors } from '@/lib/trials';
import { formatDate, fromISODate, toISODate } from '@/lib/parse/dates';
import { TrialForm } from '@/components/TrialForm';
import { CalendarLinks } from '@/components/CalendarLinks';
import css from '@/components/lapse.css?inline';

export type SaveTrial = (
  input: TrialInput,
) => Promise<{ trial?: Pick<Trial, 'renewalDate'> & Partial<Trial>; duplicate?: boolean; errors?: ValidationErrors }>;

export interface BannerProps {
  detection: Detection;
  onClose: () => void;
  onSave: SaveTrial;
}

function promptDate(renewalDate: string): string {
  const d = fromISODate(renewalDate);
  d.setDate(d.getDate() - 3);
  return formatDate(toISODate(d), true);
}

const WARN_TITLE = {
  mandateHigh: 'AutoPay limit is higher than the price',
  nonRevocable: 'Cannot be cancelled from a UPI app',
  cancelEndsFree: "Don't cancel early",
} as const;

export function Banner({ detection, onClose, onSave }: BannerProps) {
  const [open, setOpen] = useState(true);
  const [mode, setMode] = useState<'view' | 'edit' | 'saved'>('view');
  const [saved, setSaved] = useState<{ renewalDate: string; duplicate: boolean; trial?: Trial }>();
  if (!open) return null;
  const close = () => {
    setOpen(false);
    onClose();
  };
  const { headline, lines, warnings } = explainTerms(detection.terms, detection.level);
  const medium = detection.level === 'medium';

  const save = async (input: TrialInput) => {
    const res = await onSave(input);
    if (res.errors) return { errors: res.errors };
    setSaved({
      renewalDate: res.trial?.renewalDate ?? input.renewalDate,
      duplicate: Boolean(res.duplicate),
      trial: res.trial?.id ? (res.trial as Trial) : undefined,
    });
    setMode('saved');
  };
  return (
    <div class="wrap" role="complementary" aria-label="Lapse: trial terms">
      <div class="top">
        <span class="brand">Lapse</span>
        <button class="close" aria-label="Dismiss" onClick={close}>
          ×
        </button>
      </div>
      <p class="headline">{headline}</p>
      {lines.length > 0 && (
        <ul>
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {warnings.map((w) => (
        <div class="warn" key={w.kind} data-warning={w.kind}>
          <strong>{WARN_TITLE[w.kind]}</strong>
          {w.text}
        </div>
      ))}
      {mode === 'view' && (
        <div class="actions">
          <button class="btn primary" onClick={() => setMode('edit')}>
            {medium ? 'Track it' : 'Track this trial'}
          </button>
          <button class="btn ghost" onClick={close}>
            {medium ? 'Not a trial' : 'Got it'}
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <TrialForm
          initial={inputFromDetection(detection)}
          submitLabel="Save"
          autoFocus
          onSubmit={save}
          onCancel={() => setMode('view')}
        />
      )}
      {mode === 'saved' && saved && (
        <p class="note ok" role="status">
          {saved.duplicate
            ? `Already tracked. Renews ${formatDate(saved.renewalDate)}.`
            : `Saved. Lapse will ask you on ${promptDate(saved.renewalDate)}, 3 days before it renews.`}
        </p>
      )}
      {mode === 'saved' && saved?.trial && (
        <p class="note">
          <CalendarLinks trial={saved.trial} label="In case the browser is closed, add it to your calendar:" />
        </p>
      )}
    </div>
  );
}

/**
 * Mounts the banner in a shadow root so page styles cannot change it and it
 * cannot change the page. The host is a zero-size element; only the card
 * itself takes clicks, so the payment form stays usable.
 */
export function mountBanner(doc: Document, detection: Detection, onSave: SaveTrial): HTMLElement {
  doc.querySelector('lapse-banner')?.remove();
  const host = doc.createElement('lapse-banner');
  host.setAttribute('style', 'position:fixed;top:0;right:0;width:0;height:0;z-index:2147483647;');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = css;
  const root = doc.createElement('div');
  shadow.append(style, root);
  doc.documentElement.append(host);
  render(<Banner detection={detection} onSave={onSave} onClose={() => setTimeout(() => host.remove(), 0)} />, root);
  return host;
}
