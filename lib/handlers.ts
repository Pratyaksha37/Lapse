// Service worker message handling, kept separate from the entrypoint for tests.
import type { Message } from './messages';
import { addTrial, deleteAll, deleteTrial, getTrial, importTrials, updateTrial } from './storage';
import { parseImport, validateInput } from './trials';

export async function handleMessage(msg: Message, tabId?: number): Promise<unknown> {
  switch (msg.type) {
    case 'detection':
      if (tabId !== undefined) await browser.storage.session.set({ [`detection:${tabId}`]: msg.detection });
      return true;
    case 'trial:add': {
      const errors = validateInput(msg.input);
      if (Object.keys(errors).length) return { errors };
      return addTrial(msg.input);
    }
    case 'trial:update': {
      const current = await getTrial(msg.id);
      if (!current) return undefined;
      const errors = validateInput({ ...current, ...msg.patch });
      if (Object.keys(errors).length) return { errors };
      // A corrected renewal date restarts the decision prompts for the new date.
      const restart = msg.patch.renewalDate && msg.patch.renewalDate !== current.renewalDate;
      return updateTrial(msg.id, restart ? { ...msg.patch, reminders: {}, decision: undefined } : msg.patch);
    }
    case 'trials:import':
      return importTrials(parseImport(msg.trials));
    case 'data:deleteAll':
      await deleteAll();
      return true;
    case 'trial:delete':
      await deleteTrial(msg.id);
      return true;
    case 'trial:mandateRevoked':
      return updateTrial(msg.id, { mandateRevoked: true });
    case 'trial:decide':
      return updateTrial(msg.id, { decision: { choice: msg.choice, at: new Date().toISOString() } });
    default:
      return undefined;
  }
}
