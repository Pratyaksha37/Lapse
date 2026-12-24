import type { Outcome, Trial } from '@/lib/types';
import { send } from '@/lib/messages';
import { suggestedOutcome } from '@/lib/trials';

export const OUTCOME_LABEL: Record<Outcome, string> = {
  kept: 'Kept',
  cancelled: 'Cancelled',
  mistake: 'Charged by mistake',
};

/** "What happened?" Kept / Cancelled / Charged by mistake. */
export function OutcomePicker({ trial, prompt = 'What happened?' }: { trial: Trial; prompt?: string }) {
  const current = trial.outcome?.kind;
  const suggested = current ? undefined : suggestedOutcome(trial);
  return (
    <div class="flex flex-wrap items-center gap-2" role="group" aria-label={prompt}>
      <span class="text-xs text-slate-600">{prompt}</span>
      {(Object.keys(OUTCOME_LABEL) as Outcome[]).map((kind) => (
        <button
          key={kind}
          type="button"
          class={`chip ${current === kind ? 'bg-teal-50 font-semibold' : ''} ${suggested === kind ? 'border-teal-600' : ''}`}
          aria-pressed={current === kind}
          onClick={() => send({ type: 'trial:outcome', id: trial.id, kind })}
        >
          {OUTCOME_LABEL[kind]}
        </button>
      ))}
    </div>
  );
}
