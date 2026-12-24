import type { Message } from '@/lib/messages';
import { handleMessage } from '@/lib/handlers';
import { getTrial, getTrials, updateTrial } from '@/lib/storage';
import { domainsToCount, originsFor } from '@/lib/usage';
import { CONTENT_MATCHES } from '@/lib/detect/adapters';
import {
  isLapseAlarm,
  nextReminder,
  notificationId,
  parseAlarmName,
  planAlarms,
  promptText,
  trialIdFromNotification,
} from '@/lib/reminders';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: Message, sender) =>
    handleMessage(msg, sender.tab?.id, sender.url).then(async (res) => {
      if (msg.type === 'trial:decide' || msg.type === 'trial:delete') await clearPrompt(msg.id);
      if (msg.type === 'data:deleteAll') {
        for (const id of Object.keys(await browser.notifications.getAll())) {
          if (trialIdFromNotification(id)) await browser.notifications.clear(id);
        }
      }
      return res;
    }),
  );

  // Keep alarms in step with stored trials. Runs on install, on browser start
  // (which also fires reminders missed while the browser was closed) and on
  // every change to the trial list.
  browser.runtime.onInstalled.addListener(() => void syncAlarms());
  browser.runtime.onStartup.addListener(() => void syncAlarms());
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.trials) void syncAlarms();
  });

  browser.alarms.onAlarm.addListener((alarm) => void onAlarm(alarm.name));

  browser.notifications.onButtonClicked.addListener((id, index) => {
    const trialId = trialIdFromNotification(id);
    if (!trialId) return;
    if (index === 0) void decide(trialId, 'keep');
    else void openGuide(trialId, 'cancel');
  });
  browser.notifications.onClicked.addListener((id) => {
    const trialId = trialIdFromNotification(id);
    if (trialId) void openGuide(trialId);
  });

  void syncAlarms();
});

let syncing: Promise<void> = Promise.resolve();

/** Serialised so overlapping storage events cannot create duplicate alarms or scripts. */
function syncAlarms(): Promise<void> {
  const run = () => doSync().then(syncUsage);
  syncing = syncing.then(run, run);
  return syncing;
}

const USAGE_SCRIPT = 'lapse-usage';

/**
 * Runs the visit counter only on domains the user chose to count and
 * granted access to, and gives access back once a domain is no longer counted
 * (trial removed, counting stopped, or the trial has renewed).
 */
async function syncUsage(): Promise<void> {
  const granted: string[] = [];
  for (const d of domainsToCount(await getTrials(), new Date())) {
    if (await browser.permissions.contains({ origins: originsFor(d) })) granted.push(d);
  }
  const matches = granted.flatMap(originsFor);
  const existing = await browser.scripting.getRegisteredContentScripts({ ids: [USAGE_SCRIPT] });
  if (!matches.length) {
    if (existing.length) await browser.scripting.unregisterContentScripts({ ids: [USAGE_SCRIPT] });
  } else if (existing.length) {
    await browser.scripting.updateContentScripts([{ id: USAGE_SCRIPT, matches, js: ['usage.js'] }]);
  } else {
    await browser.scripting.registerContentScripts([
      { id: USAGE_SCRIPT, matches, js: ['usage.js'], runAt: 'document_idle', persistAcrossSessions: true },
    ]);
  }
  const keep = new Set([...CONTENT_MATCHES, ...matches]);
  const { origins = [] } = await browser.permissions.getAll();
  for (const origin of origins) {
    if (keep.has(origin)) continue;
    // Required permissions cannot be removed; only optional grants go.
    await browser.permissions.remove({ origins: [origin] }).catch(() => false);
  }
}

async function doSync(): Promise<void> {
  const plan = planAlarms(await getTrials(), new Date());
  const wanted = new Map(plan.map((a) => [a.name, a.when]));
  const existing = (await browser.alarms.getAll()).filter((a) => isLapseAlarm(a.name));
  for (const a of existing) {
    const when = wanted.get(a.name);
    if (when === undefined || Math.abs(a.scheduledTime - when) > 1000) await browser.alarms.clear(a.name);
    else wanted.delete(a.name);
  }
  for (const [name, when] of wanted) await browser.alarms.create(name, { when });
}

async function onAlarm(name: string): Promise<void> {
  const parsed = parseAlarmName(name);
  if (!parsed) return;
  const trial = await getTrial(parsed.id);
  if (!trial) return;
  const now = new Date();
  const next = nextReminder(trial, now);
  if (!next || next.kind !== parsed.kind || next.at > now.getTime() + 60_000) return;

  const { title, message, context } = promptText(trial, now, next.missed);
  await browser.notifications.create(notificationId(trial.id), {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title,
    message,
    contextMessage: context,
    priority: 2,
    requireInteraction: true,
    buttons: [{ title: 'Keep it' }, { title: 'Cancel it' }],
  });
  await updateTrial(trial.id, { reminders: { ...trial.reminders, [parsed.kind]: now.toISOString() } });
}

async function decide(id: string, choice: 'keep' | 'cancel'): Promise<void> {
  await handleMessage({ type: 'trial:decide', id, choice });
  await clearPrompt(id);
}

async function clearPrompt(id: string): Promise<void> {
  await browser.notifications.clear(notificationId(id));
}

async function openGuide(id: string, action?: 'cancel'): Promise<void> {
  const url = browser.runtime.getURL(`/guide.html?id=${encodeURIComponent(id)}${action ? `&action=${action}` : ''}`);
  await browser.tabs.create({ url });
  await clearPrompt(id);
}
