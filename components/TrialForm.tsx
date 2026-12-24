import { useState } from 'preact/hooks';
import type { Frequency, Money, TrialInput } from '@/lib/types';
import { validateInput, type ValidationErrors } from '@/lib/trials';
import { KNOWN_SERVICES, findService } from '@/lib/services';
import { addPeriod, toISODate, type Period } from '@/lib/parse/dates';
import { makeMoney } from '@/lib/parse/money';

export interface TrialFormProps {
  initial: Partial<TrialInput>;
  submitLabel: string;
  onSubmit: (input: TrialInput) => Promise<{ errors?: ValidationErrors } | void>;
  onCancel?: () => void;
  /** Show +7 days / +1 month / +1 year shortcuts (manual add). */
  quickDates?: boolean;
  autoFocus?: boolean;
}

const QUICK: { label: string; p: Period }[] = [
  { label: '+7 days', p: { n: 7, unit: 'day' } },
  { label: '+1 month', p: { n: 1, unit: 'month' } },
  { label: '+1 year', p: { n: 1, unit: 'year' } },
];

const EDITABLE = ['serviceName', 'renewalDate', 'price', 'frequency', 'cancelUrl', 'cancelEndsFreePeriod'] as const;

export function TrialForm({ initial, submitLabel, onSubmit, onCancel, quickDates, autoFocus }: TrialFormProps) {
  const [serviceName, setServiceName] = useState(initial.serviceName ?? '');
  const [renewalDate, setRenewalDate] = useState(initial.renewalDate ?? '');
  const [price, setPrice] = useState(initial.price ? String(initial.price.amount) : '');
  const [frequency, setFrequency] = useState<Frequency | ''>(initial.frequency ?? 'monthly');
  const [cancelUrl, setCancelUrl] = useState(initial.cancelUrl ?? '');
  const [endsFree, setEndsFree] = useState(Boolean(initial.cancelEndsFreePeriod));
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [busy, setBusy] = useState(false);
  const currency = initial.price?.currency ?? 'INR';

  const onService = (v: string) => {
    setServiceName(v);
    const known = findService(v);
    if (known && !cancelUrl) setCancelUrl(known.cancelUrl);
    if (known?.cancelEndsFreePeriod) setEndsFree(true);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    const amount = price.trim() === '' ? undefined : Number(price);
    const money: Money | undefined =
      amount === undefined || Number.isNaN(amount) ? undefined : makeMoney(amount, currency);
    const input: TrialInput = {
      ...initial,
      source: initial.source ?? 'manual',
      serviceName: serviceName.trim(),
      renewalDate,
      price: money,
      frequency: frequency || undefined,
      cancelUrl: cancelUrl.trim() || undefined,
      cancelEndsFreePeriod: endsFree || undefined,
    };
    if (price.trim() !== '' && money === undefined) {
      setErrors({ price: 'Enter a valid price.' });
      return;
    }
    const local = validateInput(input);
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    if (input.source === 'detected') {
      const edited = EDITABLE.filter((k) => JSON.stringify(input[k] ?? null) !== JSON.stringify(initial[k] ?? null));
      if (edited.length) input.editedFields = [...edited];
    }
    setBusy(true);
    const res = await onSubmit(input);
    setBusy(false);
    if (res && res.errors) setErrors(res.errors);
  };

  return (
    <form class="lapse-form" onSubmit={submit} noValidate>
      <label>
        Service
        <input
          name="serviceName"
          value={serviceName}
          list="lapse-services"
          autoFocus={autoFocus}
          autoComplete="off"
          placeholder="e.g. Spotify"
          onInput={(e) => onService(e.currentTarget.value)}
        />
        <datalist id="lapse-services">
          {KNOWN_SERVICES.map((s) => (
            <option key={s.name} value={s.name} />
          ))}
        </datalist>
        {errors.serviceName && <span class="err">{errors.serviceName}</span>}
      </label>
      <label>
        Renews on
        <input name="renewalDate" type="date" value={renewalDate} onInput={(e) => setRenewalDate(e.currentTarget.value)} />
        {quickDates && (
          <span class="chips">
            {QUICK.map((q) => (
              <button
                type="button"
                class="chip"
                key={q.label}
                onClick={() => setRenewalDate(toISODate(addPeriod(new Date(), q.p)))}
              >
                {q.label}
              </button>
            ))}
          </span>
        )}
        {errors.renewalDate && <span class="err">{errors.renewalDate}</span>}
      </label>
      <div class="row">
        <label>
          Price after ({currency === 'INR' ? '₹' : '$'})
          <input
            name="price"
            inputMode="decimal"
            value={price}
            placeholder="399"
            onInput={(e) => setPrice(e.currentTarget.value.replace(/[^\d.]/g, ''))}
          />
          {errors.price && <span class="err">{errors.price}</span>}
        </label>
        <label>
          Every
          <select name="frequency" value={frequency} onChange={(e) => setFrequency(e.currentTarget.value as Frequency)}>
            <option value="monthly">Month</option>
            <option value="yearly">Year</option>
            <option value="quarterly">3 months</option>
            <option value="weekly">Week</option>
          </select>
        </label>
      </div>
      <label>
        Cancel link (optional)
        <input
          name="cancelUrl"
          type="url"
          value={cancelUrl}
          placeholder="https://"
          onInput={(e) => setCancelUrl(e.currentTarget.value)}
        />
        {errors.cancelUrl && <span class="err">{errors.cancelUrl}</span>}
      </label>
      <label class="check">
        <input name="cancelEndsFreePeriod" type="checkbox" checked={endsFree} onChange={(e) => setEndsFree(e.currentTarget.checked)} />
        Cancelling early ends the free period
      </label>
      <div class="actions">
        <button class="btn primary" type="submit" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button class="btn ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
