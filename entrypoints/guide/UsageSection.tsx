import { useEffect, useState } from 'preact/hooks';
import type { Trial } from '@/lib/types';
import { domainForTrial, normaliseDomain, originsFor, usageLine } from '@/lib/usage';
import { send } from '@/lib/messages';
import { toISODate } from '@/lib/parse/dates';

/** Opt-in usage counting for one trial. */
export function UsageSection({ trial }: { trial: Trial }) {
  const [domain, setDomain] = useState(domainForTrial(trial) ?? '');
  const [granted, setGranted] = useState<boolean>();
  const [error, setError] = useState<string>();

  const counted = normaliseDomain(trial.serviceDomain);
  useEffect(() => {
    if (!counted) return setGranted(false);
    void browser.permissions.contains({ origins: originsFor(counted) }).then(setGranted);
  }, [counted, trial.usageTracking]);

  if (toISODate(new Date()) > trial.renewalDate) return null;

  const start = async () => {
    setError(undefined);
    const d = normaliseDomain(domain);
    if (!d) return setError('Enter the service’s website, like chatgpt.com.');
    // Must run in the click handler: Chrome only shows the prompt for a user gesture.
    const ok = await browser.permissions.request({ origins: originsFor(d) });
    if (!ok) return setError('Access was not allowed, so nothing is counted.');
    await send({ type: 'usage:enable', id: trial.id, domain: d });
    setGranted(true);
  };

  if (trial.usageTracking && granted) {
    return (
      <section class="mb-6 rounded-lg border border-slate-200 bg-white p-4 text-sm" aria-label="Usage">
        <p class="mb-1 font-medium" role="status">
          {usageLine(trial)}
        </p>
        <p class="mb-2 text-slate-600">
          Counting the days you open {counted} during the trial, on this device only. Lapse stores dates, not pages.
        </p>
        <button class="btn ghost" onClick={() => send({ type: 'usage:disable', id: trial.id })}>
          Stop counting
        </button>
      </section>
    );
  }

  return (
    <section class="mb-6 rounded-lg border border-slate-200 bg-white p-4 text-sm" aria-label="Usage">
      <p class="mb-2 text-slate-700">
        Want to see how much you use it before deciding? Lapse can count the days you open the service’s site, on this device
        only. It stores dates, not pages, and nothing else is read.
      </p>
      <div class="lapse-form">
        <label>
          Service website
          <input name="serviceDomain" value={domain} placeholder="chatgpt.com" onInput={(e) => setDomain(e.currentTarget.value)} />
          {error && <span class="err">{error}</span>}
        </label>
        <div class="actions">
          <button class="btn primary" onClick={start}>
            Count my visits
          </button>
        </div>
      </div>
    </section>
  );
}
