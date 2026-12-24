import { useEffect, useState } from 'preact/hooks';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Trial } from '@/lib/types';
import { extractItems, PdfPasswordError, type PdfJs } from '@/lib/statement/pdf';
import { parseTransactions, toRows } from '@/lib/statement/parse';
import { findRecurring, inputFromRecurring, preselect } from '@/lib/statement/recurring';
import type { RecurringDebit } from '@/lib/statement/types';
import { getTrials } from '@/lib/storage';
import { normaliseService } from '@/lib/trials';
import { send, type AddResult } from '@/lib/messages';
import { formatMoney } from '@/lib/parse/money';
import { formatDate } from '@/lib/parse/dates';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const FREQ: Record<string, string> = { weekly: 'a week', monthly: 'a month', quarterly: 'a quarter', yearly: 'a year' };
const CONF: Record<RecurringDebit['confidence'], string> = {
  high: 'Seen 3+ times',
  medium: 'Seen twice',
  low: 'AutoPay, seen once',
};

type State =
  | { step: 'pick' }
  | { step: 'password'; file: File; incorrect: boolean }
  | { step: 'reading' }
  | { step: 'results'; found: RecurringDebit[]; txnCount: number }
  | { step: 'error'; message: string };

export function StatementImport() {
  const [state, setState] = useState<State>({ step: 'pick' });
  const [password, setPassword] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tracked, setTracked] = useState<Trial[]>([]);
  const [done, setDone] = useState<string>();

  useEffect(() => {
    void getTrials().then(setTracked);
  }, [done]);
  const isTracked = (r: RecurringDebit) => tracked.some((t) => normaliseService(t.serviceName) === normaliseService(r.name));

  const read = async (file: File, pw?: string) => {
    setState({ step: 'reading' });
    setDone(undefined);
    try {
      const items = await extractItems(pdfjs as unknown as PdfJs, await file.arrayBuffer(), pw);
      const txns = parseTransactions(toRows(items));
      const found = findRecurring(txns);
      const current = await getTrials();
      setTracked(current);
      setSelected(
        new Set(
          found
            .filter((r) => preselect(r) && !current.some((t) => normaliseService(t.serviceName) === normaliseService(r.name)))
            .map((r) => r.key),
        ),
      );
      setState({ step: 'results', found, txnCount: txns.length });
    } catch (e) {
      if (e instanceof PdfPasswordError) setState({ step: 'password', file, incorrect: e.incorrect });
      else setState({ step: 'error', message: 'Lapse couldn’t read this PDF. Try the statement your bank lets you download as PDF (not a scan or photo).' });
    } finally {
      // The password is only needed once: never kept.
      setPassword('');
    }
  };

  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  };

  const track = async (found: RecurringDebit[]) => {
    let added = 0;
    for (const r of found.filter((r) => selected.has(r.key))) {
      const res = await send<AddResult | { errors: unknown }>({ type: 'trial:add', input: inputFromRecurring(r) });
      if (res && 'trial' in res && !res.duplicate) added++;
    }
    setSelected(new Set());
    setDone(`Tracking ${added} subscription${added === 1 ? '' : 's'}. Lapse will remind you before each renewal.`);
  };

  return (
    <main class="mx-auto max-w-3xl p-8 text-[15px] text-slate-900 font-sans">
      <p class="mb-1 text-sm font-semibold text-teal-700">Lapse</p>
      <h1 class="mb-2 text-2xl font-semibold">Find subscriptions in a bank statement</h1>
      <p class="mb-6 text-slate-600">
        Pick a statement PDF from your bank. Lapse reads it here on this device to find repeating debits like AutoPay mandates and
        card subscriptions. The file isn’t uploaded or stored, and transactions aren’t saved; only what you choose to track is kept.
      </p>

      {(state.step === 'pick' || state.step === 'results' || state.step === 'error') && (
        <label class="btn primary inline-block cursor-pointer">
          {state.step === 'pick' ? 'Choose statement PDF' : 'Choose another PDF'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            class="hidden"
            aria-label="Statement PDF"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (f) void read(f);
            }}
          />
        </label>
      )}

      {state.step === 'password' && (
        <form
          class="lapse-form max-w-md rounded-lg border border-slate-200 bg-white p-5"
          aria-label="Statement password"
          onSubmit={(e) => {
            e.preventDefault();
            void read(state.file, password);
          }}
        >
          <p class="font-medium">This statement is password-protected</p>
          <p class="text-sm text-slate-600">
            Banks usually use a mix of your name and birth date, or customer ID; it’s in the e-mail the statement came with. The
            password is used once to open the file and isn’t saved.
          </p>
          <label>
            PDF password
            <input
              type="password"
              name="pdfPassword"
              autocomplete="off"
              value={password}
              aria-invalid={state.incorrect}
              onInput={(e) => setPassword(e.currentTarget.value)}
            />
          </label>
          {state.incorrect && (
            <p role="alert" class="text-sm text-red-700">
              That password didn’t work. Try again.
            </p>
          )}
          <div class="actions">
            <button class="btn primary" type="submit" disabled={!password}>
              Open
            </button>
            <button class="btn" type="button" onClick={() => setState({ step: 'pick' })}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {state.step === 'reading' && (
        <p role="status" class="text-slate-600">
          Reading the statement…
        </p>
      )}

      {state.step === 'error' && (
        <p role="alert" class="mt-4 rounded-md bg-red-50 px-3 py-2 text-red-900">
          {state.message}
        </p>
      )}

      {done && (
        <p role="status" class="mt-4 rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
          {done}
        </p>
      )}

      {state.step === 'results' && (
        <section class="mt-6" aria-label="Repeating debits">
          {state.found.length === 0 ? (
            <p class="text-slate-600" data-testid="no-results">
              {state.txnCount
                ? `Read ${state.txnCount} transactions but found no repeating debits. A statement covering 3 months or more works best.`
                : 'Lapse found no transactions in this PDF. Is it a bank statement?'}
            </p>
          ) : (
            <>
              <p class="mb-3 text-slate-600">
                Read {state.txnCount} transactions and found {state.found.length} repeating debit
                {state.found.length === 1 ? '' : 's'}. Choose what to track:
              </p>
              <ul class="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" aria-label="Found subscriptions">
                {state.found.map((r) => {
                  const already = isTracked(r);
                  return (
                    <li key={r.key} class="flex items-start gap-3 p-4">
                      <input
                        type="checkbox"
                        class="mt-1"
                        aria-label={`Track ${r.name}`}
                        checked={selected.has(r.key)}
                        disabled={already}
                        onChange={() => toggle(r.key)}
                      />
                      <div class="flex-1">
                        <p class="font-medium">
                          {r.name}
                          {r.mandate && <span class="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">AutoPay mandate</span>}
                          {already && <span class="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Already tracked</span>}
                        </p>
                        <p class="text-sm text-slate-600">
                          {formatMoney(r.amount)}
                          {r.frequency ? ` ${FREQ[r.frequency]}` : ''} · next around {formatDate(r.nextDate)}
                        </p>
                        <p class="text-xs text-slate-500">
                          {CONF[r.confidence]}: {r.dates.map((d) => formatDate(d)).join(', ')}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div class="mt-4 flex items-center gap-3">
                <button class="btn primary" disabled={selected.size === 0} onClick={() => track(state.found)}>
                  Track {selected.size || ''} selected
                </button>
                <span class="text-sm text-slate-500">You can edit dates and prices afterwards in the list.</span>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}
