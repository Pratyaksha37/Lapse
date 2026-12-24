import { useEffect, useState } from 'preact/hooks';
import type { Trial, TrialInput } from '@/lib/types';
import { getTrials } from '@/lib/storage';
import { send, type AddResult } from '@/lib/messages';
import type { ValidationErrors } from '@/lib/trials';
import { TrialForm } from '@/components/TrialForm';
import { formatDate } from '@/lib/parse/dates';

export function useTrials(): Trial[] {
  const [trials, setTrials] = useState<Trial[]>([]);
  useEffect(() => {
    void getTrials().then(setTrials);
    const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && changes.trials) setTrials((changes.trials.newValue as Trial[] | undefined) ?? []);
    };
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, []);
  return trials;
}

export function App() {
  const trials = useTrials();
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState<string>();

  const add = async (input: TrialInput) => {
    const res = await send<AddResult | { errors: ValidationErrors }>({ type: 'trial:add', input: { ...input, source: 'manual' } });
    if ('errors' in res) return { errors: res.errors };
    setAdding(false);
    setFlash(res.duplicate ? `${res.trial.serviceName} is already tracked.` : `Tracking ${res.trial.serviceName}.`);
  };

  return (
    <main class="w-[360px] p-4 text-sm text-slate-900 font-sans">
      <header class="mb-3 flex items-center justify-between">
        <h1 class="text-base font-semibold text-teal-700">Lapse</h1>
        {!adding && (
          <button class="btn primary" onClick={() => (setAdding(true), setFlash(undefined))}>
            + Add trial
          </button>
        )}
      </header>

      {flash && (
        <p role="status" class="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-emerald-800">
          {flash}
        </p>
      )}

      {adding && (
        <section class="mb-4 rounded-lg border border-slate-200 p-3" aria-label="Add a trial">
          <h2 class="mb-1 font-semibold">Add a trial</h2>
          <TrialForm
            initial={{ source: 'manual' }}
            submitLabel="Add"
            quickDates
            autoFocus
            onSubmit={add}
            onCancel={() => setAdding(false)}
          />
        </section>
      )}

      {trials.length === 0 && !adding ? (
        <p class="text-slate-500">
          No trials tracked yet. Lapse spots trials at checkout, or add one with “+ Add trial”.
        </p>
      ) : (
        <ul class="divide-y divide-slate-100" aria-label="Tracked trials">
          {trials.map((t) => (
            <li key={t.id} class="py-2">
              <span class="font-medium">{t.serviceName}</span>
              <span class="ml-2 text-slate-500">renews {formatDate(t.renewalDate)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
