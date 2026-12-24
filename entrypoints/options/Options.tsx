import { useEffect, useState } from 'preact/hooks';
import type { Settings } from '@/lib/types';
import type { CancelReport } from '@/lib/cancelMap';
import { stubCancelMapClient } from '@/lib/cancelMap';
import { getOutbox, getSettings } from '@/lib/storage';
import { send } from '@/lib/messages';
import { UPI_APPS } from '@/lib/upi';

function useLocal<T>(read: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const load = () => void read().then(setValue);
    load();
    const onChange = (_c: unknown, area: string) => area === 'local' && load();
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, []);
  return value;
}

export function Options() {
  const settings = useLocal<Settings>(getSettings, {});
  const outbox = useLocal<CancelReport[]>(getOutbox, []);
  const [showOutbox, setShowOutbox] = useState(false);

  return (
    <main class="mx-auto max-w-2xl p-8 text-[15px] text-slate-900 font-sans">
      <p class="mb-1 text-sm font-semibold text-teal-700">Lapse</p>
      <h1 class="mb-6 text-2xl font-semibold">Settings</h1>

      <section class="mb-6 rounded-lg border border-slate-200 bg-white p-5" aria-label="Shared cancel map">
        <h2 class="mb-2 text-lg font-semibold">Shared cancel map</h2>
        <p class="mb-3 text-slate-600">
          When you rate how hard cancelling was, Lapse can share it anonymously so others find the cancel page faster. A report
          holds only the service name, its cancel page (without any account details), your rating, an optional tip with emails,
          numbers and links removed, and the month.
        </p>
        <label class="mb-3 flex items-center gap-2">
          <input
            type="checkbox"
            name="shareCancelMap"
            checked={Boolean(settings.shareCancelMap)}
            onChange={(e) => send({ type: 'cancelMap:setShare', share: e.currentTarget.checked })}
          />
          Share my cancel reports anonymously
        </label>
        {!stubCancelMapClient.live && (
          <p class="mb-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600" role="note">
            The shared map is not live yet, so nothing is sent. Reports wait on this device and will only be sent once it
            launches, if you are still opted in. Turning sharing off deletes them.
          </p>
        )}
        <p class="text-sm text-slate-600">
          {outbox.length} report{outbox.length === 1 ? '' : 's'} waiting.{' '}
          {outbox.length > 0 && (
            <>
              <button class="cal-link" onClick={() => setShowOutbox(!showOutbox)}>
                {showOutbox ? 'Hide' : 'Show exactly what would be sent'}
              </button>
              {' · '}
              <button class="cal-link" onClick={() => send({ type: 'cancelMap:clearOutbox' })}>
                Delete them
              </button>
            </>
          )}
        </p>
        {showOutbox && (
          <pre class="mt-3 max-h-80 overflow-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100" data-testid="outbox">
            {JSON.stringify(outbox, null, 2)}
          </pre>
        )}
      </section>

      <section class="mb-6 rounded-lg border border-slate-200 bg-white p-5" aria-label="UPI app">
        <h2 class="mb-2 text-lg font-semibold">Your UPI app</h2>
        <p class="mb-3 text-slate-600">Used to show the right steps for revoking AutoPay mandates.</p>
        <select
          class="rounded-md border border-slate-300 px-2 py-1"
          name="upiApp"
          value={settings.upiApp ?? ''}
          onChange={async (e) => {
            const { setSettings } = await import('@/lib/storage');
            await setSettings({ upiApp: (e.currentTarget.value || undefined) as Settings['upiApp'] });
          }}
        >
          <option value="">Ask each time</option>
          {UPI_APPS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </section>
    </main>
  );
}
