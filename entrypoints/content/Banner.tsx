import { render } from 'preact';
import { useState } from 'preact/hooks';
import type { Detection } from '@/lib/types';
import { explainTerms } from '@/lib/explain';
import css from './banner.css?inline';

export interface BannerProps {
  detection: Detection;
  onClose: () => void;
}

const WARN_TITLE = {
  mandateHigh: 'AutoPay limit is higher than the price',
  nonRevocable: 'Cannot be cancelled from a UPI app',
  cancelEndsFree: "Don't cancel early",
} as const;

export function Banner({ detection, onClose }: BannerProps) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const close = () => {
    setOpen(false);
    onClose();
  };
  const { headline, lines, warnings } = explainTerms(detection.terms, detection.level);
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
      <div class="actions">
        <button class="btn ghost" onClick={close}>
          Got it
        </button>
      </div>
    </div>
  );
}

/**
 * Mounts the banner in a shadow root so page styles cannot change it and it
 * cannot change the page. The host is a zero-size element; only the card
 * itself takes clicks, so the payment form stays usable.
 */
export function mountBanner(doc: Document, detection: Detection): HTMLElement {
  doc.querySelector('lapse-banner')?.remove();
  const host = doc.createElement('lapse-banner');
  host.setAttribute('style', 'position:fixed;top:0;right:0;width:0;height:0;z-index:2147483647;');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = css;
  const root = doc.createElement('div');
  shadow.append(style, root);
  doc.documentElement.append(host);
  render(<Banner detection={detection} onClose={() => setTimeout(() => host.remove(), 0)} />, root);
  return host;
}
