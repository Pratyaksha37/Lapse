// Service worker message handling, kept separate from the entrypoint for tests.
import type { Message } from './messages';
import { addTrial, deleteAll, deleteTrial, getTrial, importTrials, recordUsage, updateTrial } from './storage';
import { normaliseDomain } from './usage';
import { parseImport, validateInput } from './trials';

export async function handleMessage(msg: Message, tabId?: number, senderUrl?: string): Promise<unknown> {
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
    case 'usage:visit': {
      if (!senderUrl) return 0;
      try {
        return await recordUsage(new URL(senderUrl).hostname);
      } catch {
        return 0;
      }
    }
    case 'usage:enable': {
      const domain = normaliseDomain(msg.domain);
      if (!domain) return { errors: { serviceDomain: 'Enter the service’s website, like chatgpt.com.' } };
      return updateTrial(msg.id, { serviceDomain: domain, usageTracking: true });
    }
    case 'usage:disable':
      return updateTrial(msg.id, { usageTracking: false });
    case 'trials:import':
      return importTrials(parseImport(msg.trials));
    case 'data:deleteAll':
      await deleteAll();
      return true;
    case 'trial:delete':
      await deleteTrial(msg.id);
      return true;
    case 'trial:outcome':
      return updateTrial(msg.id, { outcome: { kind: msg.kind, at: new Date().toISOString() } });
    case 'trial:mandateRevoked':
      return updateTrial(msg.id, { mandateRevoked: true });
    case 'trial:decide':
      return updateTrial(msg.id, { decision: { choice: msg.choice, at: new Date().toISOString() } });
    default:
      return undefined;
  }
}
