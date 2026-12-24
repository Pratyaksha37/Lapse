import { useEffect, useState } from 'preact/hooks';
import type { Detection, Trial, TrialInput } from '@/lib/types';
import { exportData, getTrials } from '@/lib/storage';
import { send, type AddResult } from '@/lib/messages';
import { needsOutcome, renewalLabel, sortTrials, type ValidationErrors } from '@/lib/trials';
import { OutcomePicker, OUTCOME_LABEL } from '@/components/OutcomePicker';
import { computeMetrics, metricsSummary } from '@/lib/metrics';
import { TrialForm } from '@/components/TrialForm';
import { CalendarLinks } from '@/components/CalendarLinks';
import { downloadIcs, reminderEvents } from '@/lib/calendar';
import { formatDate, toISODate } from '@/lib/parse/dates';
import { priceText } from '@/lib/explain';
import { usageLine } from '@/lib/usage';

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

const TONE: Record<string, string> = {
  urgent: 'bg-red-50 text-red-700 ring-red-200',
  soon: 'bg-amber-50 text-amber-800 ring-amber-200',
  later: 'bg-slate-50 text-slate-700 ring-slate-200',
  past: 'bg-slate-100 text-slate-500 ring-slate-200',
};

function openGuide(id: string, action?: 'cancel') {
  void browser.tabs.create({
    url: browser.runtime.getURL(`/guide.html?id=${encodeURIComponent(id)}${action ? `&action=${action}` : ''}`),
  });
}

function TrialRow({ t, onEdit }: { t: Trial; onEdit: () => void }) {
  const label = renewalLabel(t.renewalDate);
  const status = t.outcome
    ? OUTCOME_LABEL[t.outcome.kind]
    : t.decision?.choice === 'keep'
      ? 'Kept'
      : t.decision?.choice === 'cancel'
        ? t.mandateMax && !t.mandateRevoked && !t.nonRevocable
          ? 'Cancelled · revoke mandate'
          : 'Cancelled'
        : undefined;
  return (
    <li class="py-2.5" data-trial={t.serviceName}>
      <div class="flex items-start justify-between gap-2">
        <button class="min-w-0 flex-1 text-left" onClick={() => openGuide(t.id)} title="Open decision and cancel guide">
          <span class="block truncate font-medium">{t.serviceName}</span>
          <span class="block text-xs text-slate-500">
            {formatDate(t.renewalDate)}
            {t.price ? ` · ${priceText(t.price, t.frequency)}` : ''}
          </span>
          {t.usageTracking && <span class="block text-xs text-slate-500">{usageLine(t)}</span>}
          {status && <span class="mt-0.5 block text-xs font-medium text-teal-700">{status}</span>}
        </button>
        <span class={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${TONE[label.tone]}`} data-days={label.days}>
          {label.text}
        </span>
      </div>
      <div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {!t.decision && !t.outcome && label.days >= 0 && (
          <button class="text-teal-700 hover:underline" onClick={() => openGuide(t.id)}>
            Decide
          </button>
        )}
        <button class="text-slate-600 hover:underline" onClick={onEdit}>
          Edit
        </button>
        <button
          class="text-slate-600 hover:underline"
          onClick={() => confirm(`Stop tracking ${t.serviceName}?`) && send({ type: 'trial:delete', id: t.id })}
        >
          Remove
        </button>
      </div>
      <div class="mt-1">
        <CalendarLinks trial={t} />
      </div>
      {needsOutcome(t) && (
        <div class="mt-1.5">
          <OutcomePicker trial={t} prompt="Renewed. What happened?" />
        </div>
      )}
      {t.outcome?.kind === 'mistake' && (
        <button class="mt-1 text-xs font-medium text-teal-700 hover:underline" onClick={() => openGuide(t.id, 'cancel')}>
          Cancel and revoke the mandate now
        </button>
      )}
    </li>
  );
}

export function App() {
  const trials = sortTrials(useTrials());
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [flash, setFlash] = useState<string>();

  const add = async (input: TrialInput) => {
    const res = await send<AddResult | { errors: ValidationErrors }>({ type: 'trial:add', input: { ...input, source: 'manual' } });
    if ('errors' in res) return { errors: res.errors };
    setAdding(false);
    setFlash(res.duplicate ? `${res.trial.serviceName} is already tracked.` : `Tracking ${res.trial.serviceName}.`);
  };

  const save = (id: string) => async (input: TrialInput) => {
    const { serviceName, renewalDate, price, frequency, cancelUrl, cancelEndsFreePeriod } = input;
    const patch = { serviceName, renewalDate, price, frequency, cancelUrl, cancelEndsFreePeriod };
    const res = await send<Trial | { errors: ValidationErrors }>({ type: 'trial:update', id, patch });
    if (res && 'errors' in res) return { errors: res.errors };
    setEditing(undefined);
    setFlash('Saved.');
  };

  const checkPage = async () => {
    setFlash(undefined);
    // The active tab. When this page is open in a tab itself rather than as
    // the toolbar popup, use the tab the user was on most recently instead.
    const self = await browser.tabs.getCurrent();
    const tabs = await browser.tabs.query({ currentWindow: true });
    const tab = self
      ? tabs.filter((t) => t.id !== self.id).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
      : tabs.find((t) => t.active);
    // URLs are only visible for the active tab (activeTab); others are tried as-is.
    if (!tab?.id || (tab.url !== undefined && !/^https?:/.test(tab.url))) {
      setFlash('Lapse can only check web pages.');
      return;
    }
    const tabId = tab.id;
    const ask = () => browser.tabs.sendMessage(tabId, { type: 'page:check' }) as Promise<Detection | undefined>;
    try {
      // Listed payment pages already run the content script. Elsewhere, inject
      // it for this page only, using the activeTab grant from opening the popup.
      const d = await ask().catch(async () => {
        await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/content.js'] });
        return ask();
      });
      setFlash(
        d && d.level !== 'low'
          ? 'Found trial terms. See the banner on the page.'
          : 'No trial terms found on this page. You can add it by hand.',
      );
    } catch {
      setFlash('Lapse cannot check this page.');
    }
  };

  const exportJson = async () => {
    const blob = new Blob([JSON.stringify(await exportData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lapse-export-${toISODate(new Date())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = await send<{ added: number; skipped: number }>({ type: 'trials:import', trials: JSON.parse(await file.text()) });
      setFlash(`Imported ${res.added} trial${res.added === 1 ? '' : 's'}${res.skipped ? `, skipped ${res.skipped} already tracked` : ''}.`);
    } catch {
      setFlash('That file is not a Lapse export.');
    }
  };

  const deleteAll = async () => {
    if (!confirm('Delete all Lapse data on this device? This cannot be undone.')) return;
    await send({ type: 'data:deleteAll' });
    setFlash('All Lapse data deleted.');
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
          <TrialForm initial={{ source: 'manual' }} submitLabel="Add" quickDates autoFocus onSubmit={add} onCancel={() => setAdding(false)} />
        </section>
      )}

      {trials.length === 0 && !adding ? (
        <p class="text-slate-500">No trials tracked yet. Lapse spots trials at checkout, or add one with “+ Add trial”.</p>
      ) : (
        <ul class="divide-y divide-slate-100" aria-label="Tracked trials">
          {trials.map((t) =>
            editing === t.id ? (
              <li key={t.id} class="py-2.5">
                <TrialForm initial={t} submitLabel="Save" autoFocus onSubmit={save(t.id)} onCancel={() => setEditing(undefined)} />
              </li>
            ) : (
              <TrialRow key={t.id} t={t} onEdit={() => setEditing(t.id)} />
            ),
          )}
        </ul>
      )}

      <footer class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <button class="font-medium text-teal-700 hover:underline" onClick={checkPage}>
          Check this page
        </button>
        {trials.some((t) => !t.decision && reminderEvents(t).length) && (
          <button class="hover:underline" onClick={() => downloadIcs(trials)} title="All upcoming reminders as one calendar file">
            Calendar (.ics)
          </button>
        )}
        <button class="hover:underline" onClick={exportJson}>
          Export
        </button>
        <label class="cursor-pointer hover:underline">
          Import
          <input
            type="file"
            accept="application/json,.json"
            class="hidden"
            aria-label="Import"
            onChange={(e) => importJson(e.currentTarget.files?.[0])}
          />
        </label>
        {trials.length > 0 && (
          <button class="hover:underline" onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/recap.html') })}>
            Year recap
          </button>
        )}
        <button
          class="hover:underline"
          title="Find subscriptions in a bank statement PDF"
          onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/statement.html') })}
        >
          Scan statement
        </button>
        <button class="hover:underline" onClick={() => browser.runtime.openOptionsPage()}>
          Settings
        </button>
        <button class="text-red-700 hover:underline" onClick={deleteAll}>
          Delete all
        </button>
        <span class="ml-auto text-slate-400">Stored on this device only</span>
        {trials.some((t) => t.outcome) && (
          <span class="w-full text-slate-500" data-testid="metrics">
            {metricsSummary(computeMetrics(trials))}
          </span>
        )}
      </footer>
    </main>
  );
}
