import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Trial } from '@/lib/types';
import { getTrials } from '@/lib/storage';
import { computeRecap, recapText, recapYears, type RecapStatus } from '@/lib/recap';
import { formatDate } from '@/lib/parse/dates';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const STATUS: Record<RecapStatus, { label: string; cls: string }> = {
  kept: { label: 'Kept', cls: 'bg-teal-50 text-teal-800' },
  cancelled: { label: 'Cancelled', cls: 'bg-emerald-50 text-emerald-800' },
  mistake: { label: 'Charged by mistake', cls: 'bg-red-50 text-red-800' },
  slipped: { label: 'Renewed, no decision', cls: 'bg-amber-50 text-amber-800' },
  upcoming: { label: 'Upcoming', cls: 'bg-slate-100 text-slate-600' },
};

function Stat({ label, value, note, testid }: { label: string; value: string; note?: string; testid: string }) {
  return (
    <div class="rounded-lg border border-slate-200 bg-white p-4" data-testid={testid}>
      <p class="text-sm text-slate-500">{label}</p>
      <p class="text-2xl font-semibold tabular-nums">{value}</p>
      {note && <p class="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

export function Recap({ initialYear }: { initialYear?: number }) {
  const [trials, setTrials] = useState<Trial[]>();
  const [year, setYear] = useState(initialYear ?? new Date().getFullYear());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void getTrials().then(setTrials);
  }, []);

  const recap = useMemo(() => (trials ? computeRecap(trials, year) : undefined), [trials, year]);
  if (!trials || !recap) return null;
  const years = recapYears(trials);

  const copy = async () => {
    await navigator.clipboard.writeText(recapText(recap));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main class="mx-auto max-w-3xl p-8 text-[15px] text-slate-900 font-sans">
      <p class="mb-1 text-sm font-semibold text-teal-700">Lapse</p>
      <div class="mb-6 flex items-center gap-3">
        <h1 class="text-2xl font-semibold">
          Your {year}
          {recap.complete ? '' : ' so far'}
        </h1>
        {years.length > 1 && (
          <select
            aria-label="Year"
            class="rounded-md border border-slate-300 px-2 py-1 text-sm"
            value={year}
            onChange={(e) => setYear(Number(e.currentTarget.value))}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
      </div>

      {recap.items.length === 0 ? (
        <p class="text-slate-600" data-testid="recap-empty">
          No trials renew in {year}. Track a trial and its outcome will show up here.
        </p>
      ) : (
        <>
          <div class="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat
              testid="stat-saved"
              label="Not wasted"
              value={rupees(recap.savedInr)}
              note={`a year, from ${recap.counts.cancelled + recap.counts.mistake} cancelled`}
            />
            <Stat
              testid="stat-spent"
              label="Spent"
              value={rupees(recap.spentInr)}
              note={recap.complete ? `in ${year}` : 'so far this year'}
            />
            <Stat testid="stat-kept" label="Kept on purpose" value={String(recap.counts.kept)} />
            <Stat
              testid="stat-slipped"
              label="Slipped through"
              value={String(recap.counts.slipped + recap.counts.mistake)}
              note={recap.wastedInr ? `${rupees(recap.wastedInr)} charged` : undefined}
            />
          </div>

          {(recap.biggestSave || recap.decidedInTime !== undefined) && (
            <p class="mb-6 text-slate-700" data-testid="recap-highlight">
              {recap.biggestSave && (
                <>
                  Biggest save: <strong>{recap.biggestSave.serviceName}</strong>, {rupees(recap.biggestSave.savedInr)} a year.{' '}
                </>
              )}
              {recap.decidedInTime !== undefined && <>You decided {Math.round(recap.decidedInTime * 100)}% of renewals in time.</>}
            </p>
          )}

          <ul class="mb-6 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" aria-label="Trials this year">
            {recap.items.map((i) => (
              <li key={i.id} class="flex items-center gap-3 p-4">
                <div class="flex-1">
                  <p class="font-medium">{i.serviceName}</p>
                  <p class="text-sm text-slate-500">
                    {i.status === 'upcoming' ? 'Renews' : 'Renewed'} {formatDate(i.renewalDate)}
                    {i.usageDays !== undefined && ` · used on ${i.usageDays} day${i.usageDays === 1 ? '' : 's'}`}
                    {i.perDayUsedInr !== undefined && ` · ${rupees(i.perDayUsedInr)} per day used`}
                  </p>
                </div>
                <span class={`rounded px-2 py-0.5 text-xs ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                <span class="w-28 text-right text-sm tabular-nums">
                  {i.savedInr > 0 && <span class="text-emerald-700">+{rupees(i.savedInr)}/yr</span>}
                  {i.savedInr > 0 && i.spentInr > 0 && <br />}
                  {i.spentInr > 0 && <span class="text-slate-600">−{rupees(i.spentInr)}</span>}
                </span>
              </li>
            ))}
          </ul>

          <div class="flex items-center gap-3">
            <button
              class="whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
              onClick={copy}
            >
              {copied ? 'Copied' : 'Copy summary'}
            </button>
            <span class="text-sm text-slate-500">
              The summary has totals only, no service names. Amounts in other currencies are approximate.
            </span>
          </div>
        </>
      )}
    </main>
  );
}
