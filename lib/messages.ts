// Typed messages between the content script, service worker, popup and guide page.
import type { Detection, Difficulty, Outcome, Trial, TrialInput } from './types';

export type Message =
  | { type: 'detection'; detection: Detection }
  | { type: 'trial:add'; input: TrialInput }
  | { type: 'trial:update'; id: string; patch: Partial<TrialInput> }
  | { type: 'trial:delete'; id: string }
  | { type: 'trial:decide'; id: string; choice: 'keep' | 'cancel' }
  | { type: 'trial:mandateRevoked'; id: string }
  | { type: 'trial:outcome'; id: string; kind: Outcome }
  | { type: 'cancelMap:report'; id: string; difficulty: Difficulty; steps?: string }
  | { type: 'cancelMap:setShare'; share: boolean }
  | { type: 'cancelMap:clearOutbox' }
  | { type: 'usage:visit' }
  | { type: 'usage:enable'; id: string; domain: string }
  | { type: 'usage:disable'; id: string }
  | { type: 'trials:import'; trials: unknown }
  | { type: 'data:deleteAll' }
  | { type: 'page:check' };

export type AddResult = { trial: Trial; duplicate: boolean };

export function send<T = unknown>(message: Message): Promise<T> {
  return browser.runtime.sendMessage(message) as Promise<T>;
}
