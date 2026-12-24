import { useEffect, useState } from 'preact/hooks';
import type { Difficulty, Trial } from '@/lib/types';
import { getSettings } from '@/lib/storage';
import { send } from '@/lib/messages';

const LABEL: Record<Difficulty, string> = { easy: 'Easy', ok: 'OK', hard: 'Hard' };

/** Asks "How hard was cancelling?"; shared only if the user opts in. */
export function CancelFeedbackForm({ trial }: { trial: Trial }) {
  const [difficulty, setDifficulty] = useState<Difficulty>();
  const [steps, setSteps] = useState('');
  const [share, setShare] = useState(false);
  const [shareSetting, setShareSetting] = useState<boolean>();
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    void getSettings().then((s) => {
      setShareSetting(Boolean(s.shareCancelMap));
      setShare(Boolean(s.shareCancelMap));
    });
  }, []);

  if (trial.cancelFeedback) {
    return (
      <p class="text-sm text-slate-600" data-testid="feedback-done">
        Thanks. You rated cancelling {trial.serviceName} as {LABEL[trial.cancelFeedback.difficulty].toLowerCase()}
        {queued ? ', and it is queued for the shared cancel map.' : '.'}
      </p>
    );
  }

  const save = async () => {
    if (!difficulty) return;
    if (share !== shareSetting) {
      await send({ type: 'cancelMap:setShare', share });
      setShareSetting(share);
    }
    const res = await send<{ queued?: number }>({ type: 'cancelMap:report', id: trial.id, difficulty, steps });
    setQueued(Boolean(res?.queued));
  };

  return (
    <div class="lapse-form" aria-label="How hard was cancelling?" role="group">
      <p class="font-medium">How hard was cancelling {trial.serviceName}?</p>
      <div class="flex gap-2" role="radiogroup" aria-label="Difficulty">
        {(Object.keys(LABEL) as Difficulty[]).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={difficulty === d}
            class={`chip ${difficulty === d ? 'bg-teal-50 font-semibold' : ''}`}
            onClick={() => setDifficulty(d)}
          >
            {LABEL[d]}
          </button>
        ))}
      </div>
      <label>
        Anything that would help others? (optional)
        <input
          name="steps"
          maxLength={300}
          value={steps}
          placeholder="e.g. Cancel is under Account › Plan › Manage"
          onInput={(e) => setSteps(e.currentTarget.value)}
        />
      </label>
      <label class="check">
        <input type="checkbox" name="share" checked={share} onChange={(e) => setShare(e.currentTarget.checked)} />
        Share anonymously in the shared cancel map (service, cancel page, rating and tip only; no account details)
      </label>
      <div class="actions">
        <button class="btn primary" type="button" disabled={!difficulty} onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}
