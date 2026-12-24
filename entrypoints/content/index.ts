import { detect } from '@/lib/detect';
import { CONTENT_MATCHES } from '@/lib/detect/adapters';
import type { Detection } from '@/lib/types';
import { send } from '@/lib/messages';
import { mountBanner, type SaveTrial } from './Banner';

const RANK = { low: 0, medium: 1, high: 2 } as const;
/** Checkout pages render late (SPAs, iframes); keep watching for this long. */
const WATCH_MS = 60_000;
const DEBOUNCE_MS = 600;

export default defineContentScript({
  // Only the published list of payment-provider domains. Other pages run this
  // script only when the user clicks "Check this page" (activeTab + scripting).
  matches: CONTENT_MATCHES,
  allFrames: true,
  runAt: 'document_idle',
  main(ctx) {
    const w = window as typeof window & { __lapse?: boolean };
    if (w.__lapse) return;
    w.__lapse = true;

    let best: Detection | undefined;

    const run = (explicit = false): Detection => {
      const d = detect(document, location.href);
      if (!best || RANK[d.level] > RANK[best.level] || (d.level === best.level && d.score > best.score)) {
        best = d;
        if (d.level !== 'low') void send({ type: 'detection', detection: d }).catch(() => {});
        onDetection(d, explicit);
      } else if (explicit) {
        // The user asked: show the banner again even if they dismissed it.
        onDetection(best, true);
      }
      return best;
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      if (best?.level === 'high') return;
      clearTimeout(timer);
      timer = setTimeout(() => run(), DEBOUNCE_MS);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    ctx.setTimeout(() => observer.disconnect(), WATCH_MS);
    ctx.onInvalidated(() => observer.disconnect());

    browser.runtime.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === 'page:check') return Promise.resolve(run(true));
    });

    run();
  },
});

let dismissed = false;

/** Shows the checkout banner for medium and high confidence; low shows nothing. */
function onDetection(d: Detection, explicit: boolean): void {
  if (d.level === 'low' || (dismissed && !explicit)) return;
  const save: SaveTrial = (input) => send({ type: 'trial:add', input });
  const host = mountBanner(document, d, save);
  new MutationObserver((_, obs) => {
    if (!host.isConnected) {
      dismissed = true;
      obs.disconnect();
    }
  }).observe(document.documentElement, { childList: true });
}
