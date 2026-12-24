// Service worker message handling, kept separate from the entrypoint for tests.
import type { Message } from './messages';
import { addTrial, deleteTrial, updateTrial } from './storage';
import { validateInput } from './trials';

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
    case 'trial:update':
      return updateTrial(msg.id, msg.patch);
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
