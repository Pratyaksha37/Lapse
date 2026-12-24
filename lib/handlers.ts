// Service worker message handling, kept separate from the entrypoint for tests.
import type { Message } from './messages';
import {
  addTrial,
  deleteAll,
  deleteTrial,
  getOutbox,
  getSettings,
  getTrial,
  importTrials,
  recordUsage,
  setOutbox,
  setSettings,
  updateTrial,
} from './storage';
import { stubCancelMapClient, toReport, type CancelMapClient } from './cancelMap';
import { normaliseDomain } from './usage';
import { parseImport, validateInput } from './trials';

export async function handleMessage(
  msg: Message,
  tabId?: number,
  senderUrl?: string,
  cancelMap: CancelMapClient = stubCancelMapClient,
): Promise<unknown> {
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
    case 'cancelMap:report': {
      const trial = await getTrial(msg.id);
      if (!trial) return undefined;
      const updated = await updateTrial(msg.id, {
        cancelFeedback: { difficulty: msg.difficulty, steps: msg.steps?.trim() || undefined, at: new Date().toISOString() },
      });
      const settings = await getSettings();
      if (!settings.shareCancelMap) return { trial: updated, queued: 0 };
      const outbox = [...(await getOutbox()), toReport(trial, msg.difficulty, msg.steps, trial.mandateRevoked ? settings.upiApp : undefined)];
      // Sends nothing while the map is not live; reports wait on the device.
      const { sent } = cancelMap.live ? await cancelMap.submit(outbox) : { sent: 0 };
      await setOutbox(outbox.slice(sent));
      return { trial: updated, queued: outbox.length - sent };
    }
    case 'cancelMap:setShare':
      await setSettings({ shareCancelMap: msg.share });
      if (!msg.share) await setOutbox([]);
      return true;
    case 'cancelMap:clearOutbox':
      await setOutbox([]);
      return true;
    case 'trial:mandateRevoked':
      return updateTrial(msg.id, { mandateRevoked: true });
    case 'trial:decide':
      return updateTrial(msg.id, { decision: { choice: msg.choice, at: new Date().toISOString() } });
    default:
      return undefined;
  }
}
