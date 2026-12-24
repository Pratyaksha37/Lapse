// Typed messages between the content script, service worker, popup and guide page.
import type { Detection, Outcome, Trial, TrialInput } from './types';

export type Message =
  | { type: 'detection'; detection: Detection }
  | { type: 'trial:add'; input: TrialInput }
  | { type: 'trial:update'; id: string; patch: Partial<TrialInput> }
  | { type: 'trial:delete'; id: string }
  | { type: 'trial:decide'; id: string; choice: 'keep' | 'cancel' }
  | { type: 'trial:mandateRevoked'; id: string }
  | { type: 'trial:outcome'; id: string; kind: Outcome }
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
