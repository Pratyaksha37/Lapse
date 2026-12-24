import { useEffect, useState } from 'preact/hooks';
import type { Trial } from '@/lib/types';
import { getTrial } from '@/lib/storage';
import { send } from '@/lib/messages';
import { daysUntil, formatDate } from '@/lib/parse/dates';
import { priceText } from '@/lib/explain';

export function useTrial(id: string): Trial | null | undefined {
  const [trial, setTrial] = useState<Trial | null | undefined>(undefined);
  useEffect(() => {
    const load = () => void getTrial(id).then((t) => setTrial(t ?? null));
    load();
    const onChange = (_c: unknown, area: string) => area === 'local' && load();
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, [id]);
  return trial;
}

export function Guide({ id, action }: { id: string; action?: string }) {
  const trial = useTrial(id);
  const [view, setView] = useState<'decide' | 'cancel'>(action === 'cancel' ? 'cancel' : 'decide');

  if (trial === undefined) return null;
  if (trial === null) {
    return (
      <main class="mx-auto max-w-xl p-8 text-slate-700">
        <p>This trial is no longer tracked.</p>
      </main>
    );
  }

  const days = daysUntil(trial.renewalDate, new Date());
  const price = trial.price ? priceText(trial.price, trial.frequency) : undefined;
  const keep = () => send({ type: 'trial:decide', id, choice: 'keep' });
  const cancel = async () => {
    await send({ type: 'trial:decide', id, choice: 'cancel' });
    setView('cancel');
  };

  return (
    <main class="mx-auto max-w-xl p-8 text-[15px] text-slate-900 font-sans">
      <p class="mb-1 text-sm font-semibold text-teal-700">Lapse</p>
      <h1 class="mb-1 text-2xl font-semibold">{trial.serviceName}</h1>
      <p class="mb-6 text-slate-600">
        Renews {formatDate(trial.renewalDate)}
        {days >= 0 ? ` (${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`})` : ''}
        {price ? ` · ${price}` : ''}
      </p>

      {trial.decision?.choice === 'keep' && view === 'decide' ? (
        <section role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          Kept. It renews on purpose on {formatDate(trial.renewalDate)}
          {price ? ` for ${price}` : ''}.
          <button class="btn ghost ml-3" onClick={() => setView('cancel')}>
            Changed your mind?
          </button>
        </section>
      ) : view === 'decide' && !trial.decision ? (
        <section class="rounded-lg border border-slate-200 bg-white p-5">
          <h2 class="mb-3 text-lg font-semibold">{price ? `Keep it for ${price}?` : 'Keep it?'}</h2>
          <div class="actions">
            <button class="btn primary" onClick={keep}>
              Keep it
            </button>
            <button class="btn ghost" onClick={cancel}>
              Cancel it
            </button>
          </div>
        </section>
      ) : (
        <section class="rounded-lg border border-slate-200 bg-white p-5" aria-label="Cancel">
          <h2 class="mb-3 text-lg font-semibold">Cancel {trial.serviceName}</h2>
          {trial.cancelUrl ? (
            <a class="btn primary" href={trial.cancelUrl} target="_blank" rel="noopener noreferrer">
              Open the cancel page
            </a>
          ) : (
            <p class="text-slate-600">Open your {trial.serviceName} account settings and cancel the subscription.</p>
          )}
        </section>
      )}
    </main>
  );
}
