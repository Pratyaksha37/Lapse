import { useEffect, useState } from 'preact/hooks';
import type { Trial } from '@/lib/types';
import { getTrial } from '@/lib/storage';
import { send } from '@/lib/messages';
import { daysUntil, formatDate } from '@/lib/parse/dates';
import { priceText } from '@/lib/explain';
import { earlyCancelWarning } from '@/lib/reminders';
import { CancelGuide } from './CancelGuide';
import { CalendarLinks } from '@/components/CalendarLinks';
import { UsageSection } from './UsageSection';
import { OutcomePicker } from '@/components/OutcomePicker';
import { usageLine } from '@/lib/usage';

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
  const [view, setView] = useState<'decide' | 'warn' | 'later' | 'cancel'>('decide');
  const [started, setStarted] = useState(false);

  // Arriving from the notification's "Cancel it": warn first if cancelling now
  // would end the free period, otherwise record the decision.
  useEffect(() => {
    if (!trial || started) return;
    setStarted(true);
    if (action !== 'cancel' || trial.decision) return;
    if (earlyCancelWarning(trial, new Date())) setView('warn');
    else void send({ type: 'trial:decide', id, choice: 'cancel' }).then(() => setView('cancel'));
  }, [trial]);

  if (trial === undefined) return null;
  if (trial === null) {
    return (
      <main class="mx-auto max-w-xl p-8 text-slate-700">
        <p>This trial is no longer tracked.</p>
      </main>
    );
  }

  const now = new Date();
  const days = daysUntil(trial.renewalDate, now);
  const price = trial.price ? priceText(trial.price, trial.frequency) : undefined;
  const warning = earlyCancelWarning(trial, now);
  const keep = () => send({ type: 'trial:decide', id, choice: 'keep' });
  const confirmCancel = async () => {
    await send({ type: 'trial:decide', id, choice: 'cancel' });
    setView('cancel');
  };
  // If cancelling now would end the free period, say so first.
  const cancel = () => (warning ? setView('warn') : confirmCancel());



  return (
    <main class="mx-auto max-w-xl p-8 text-[15px] text-slate-900 font-sans">
      <p class="mb-1 text-sm font-semibold text-teal-700">Lapse</p>
      <h1 class="mb-1 text-2xl font-semibold">{trial.serviceName}</h1>
      <p class="mb-6 text-slate-600">
        Renews {formatDate(trial.renewalDate)}
        {days >= 0 ? ` (${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`})` : ''}
        {price ? ` · ${price}` : ''}
      </p>
      <p class="-mt-4 mb-6">
        <CalendarLinks trial={trial} />
      </p>
      <UsageSection trial={trial} />
      {(days < 0 || trial.outcome) && (
        <section class="mb-6 rounded-lg border border-slate-200 bg-white p-4" aria-label="Outcome">
          <OutcomePicker trial={trial} prompt={days < 0 ? `It renewed on ${formatDate(trial.renewalDate)}. What happened?` : 'What happened?'} />
          {trial.outcome?.kind === 'mistake' && (
            <p class="mt-3 text-sm text-slate-700" data-testid="mistake-help">
              Sorry this slipped through. Cancel and revoke the mandate below so it does not happen again. You can also ask{' '}
              {trial.serviceName} for a refund.
            </p>
          )}
        </section>
      )}

      {view === 'warn' && warning ? (
        <section class="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950" aria-label="Don't cancel yet">
          <h2 class="mb-2 text-lg font-semibold">Don’t cancel yet</h2>
          <p class="mb-2">
            Cancelling {trial.serviceName} now ends your free period immediately. You would lose {warning.freeDaysLeft} days of
            free use.
          </p>
          <p class="mb-4">
            It renews on {formatDate(trial.renewalDate)}. Lapse will ask you on {formatDate(warning.remindOn)}, 3 days before, so
            you can cancel then and keep the free time.
          </p>
          <div class="actions">
            <button class="btn primary" onClick={() => setView('later')}>
              Remind me then
            </button>
            <button class="btn ghost" onClick={confirmCancel}>
              Cancel anyway
            </button>
          </div>
        </section>
      ) : view === 'later' && warning ? (
        <section role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          OK. Lapse will ask you on {formatDate(warning.remindOn)}. Enjoy the free period until then.
        </section>
      ) : trial.outcome?.kind === 'mistake' ? (
        <CancelGuide trial={trial} />
      ) : trial.decision?.choice === 'keep' && view === 'decide' ? (
        <section role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          Kept. It renews on purpose on {formatDate(trial.renewalDate)}
          {price ? ` for ${price}` : ''}.
          <button class="btn ghost ml-3" onClick={cancel}>
            Changed your mind?
          </button>
        </section>
      ) : view === 'decide' && !trial.decision && days >= 0 ? (
        <section class="rounded-lg border border-slate-200 bg-white p-5">
          {usageLine(trial) && <p class="mb-1 text-slate-600" data-testid="usage-line">{usageLine(trial)}</p>}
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
      ) : days < 0 && (!trial.outcome || trial.outcome.kind === 'kept') ? null : (
        <CancelGuide trial={trial} />
      )}
    </main>
  );
}
