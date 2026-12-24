import { useEffect, useState } from 'preact/hooks';
import type { Trial, UpiAppId } from '@/lib/types';
import { CARD_MANDATE, NON_REVOCABLE, SEARCH_FALLBACK, UPI_APPS, upiGuide } from '@/lib/upi';
import { getSettings, setSettings } from '@/lib/storage';
import { send } from '@/lib/messages';
import { formatMoney } from '@/lib/parse/money';
import { CancelFeedbackForm } from './CancelFeedbackForm';

/** Cancel guide: the service's cancel page, then the mandate-revoke steps. */
export function CancelGuide({ trial }: { trial: Trial }) {
  const [app, setApp] = useState<UpiAppId>();
  const [cancelledService, setCancelledService] = useState(false);

  useEffect(() => {
    void getSettings().then((s) => setApp(s.upiApp));
  }, []);

  const pick = (id: UpiAppId) => {
    setApp(id);
    void setSettings({ upiApp: id });
  };
  const guide = upiGuide(app);
  const s = trial.serviceName;

  return (
    <section class="rounded-lg border border-slate-200 bg-white p-5" aria-label="Cancel guide">
      <h2 class="mb-4 text-lg font-semibold">Cancel {s}</h2>

      <ol class="space-y-6">
        <li>
          <h3 class="mb-2 font-semibold">1. Cancel on {s}</h3>
          {trial.cancelUrl ? (
            <a
              class="btn primary"
              href={trial.cancelUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setCancelledService(true)}
            >
              Open the {s} cancel page
            </a>
          ) : (
            <p class="text-slate-600">Open your {s} account settings and cancel the subscription.</p>
          )}
          {!cancelledService && (
            <button class="btn ghost ml-2" onClick={() => setCancelledService(true)}>
              I’ve cancelled it
            </button>
          )}
        </li>

        <li>
          <h3 class="mb-1 font-semibold">2. Revoke the AutoPay mandate</h3>
          {cancelledService && !trial.mandateRevoked && (
            <p class="mb-2 rounded-md bg-amber-50 px-3 py-2 text-amber-900" role="note">
              Cancelling on {s} does not always stop the mandate. Revoke it too so no more money can be debited.
            </p>
          )}
          {trial.mandateMax && (
            <p class="mb-2 text-slate-600">
              This mandate allows debits of up to {formatMoney(trial.mandateMax)}.
            </p>
          )}

          {trial.nonRevocable ? (
            <p class="rounded-md bg-amber-50 px-3 py-2 text-amber-900" data-testid="non-revocable">
              {NON_REVOCABLE(s)}
            </p>
          ) : trial.mandateRevoked ? (
            <p role="status" class="rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
              Done. The mandate is revoked, so {s} can no longer debit you.
            </p>
          ) : (
            <>
              <p class="mb-2 text-slate-600">Which UPI app did you use?</p>
              <div class="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="UPI app">
                {UPI_APPS.map((a) => (
                  <button
                    key={a.id}
                    role="radio"
                    aria-checked={app === a.id}
                    class={`chip ${app === a.id ? 'bg-teal-50 font-semibold' : ''}`}
                    onClick={() => pick(a.id)}
                  >
                    {a.name}
                  </button>
                ))}
              </div>
              {guide && (
                <ol class="mb-3 list-decimal space-y-1 pl-5" aria-label={`${guide.name} steps`}>
                  {guide.steps(s).map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
              <p class="mb-2 text-xs text-slate-500">{SEARCH_FALLBACK}</p>
              <p class="mb-3 text-xs text-slate-500">{CARD_MANDATE}</p>
              <button class="btn primary" onClick={() => send({ type: 'trial:mandateRevoked', id: trial.id })}>
                I’ve revoked the mandate
              </button>
            </>
          )}
        </li>
      </ol>
      {(cancelledService || trial.mandateRevoked || trial.outcome?.kind === 'cancelled' || trial.cancelFeedback) && (
        <div class="mt-6 border-t border-slate-100 pt-4">
          <CancelFeedbackForm trial={trial} />
        </div>
      )}
    </section>
  );
}
