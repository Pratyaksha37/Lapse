// Usage context: how many days the service's own site was visited
// during the trial, counted on the device. Lapse records the date of a visit
// to the tracked service's domain and nothing else: no URLs, no other sites.
import type { Trial } from './types';
import { findService } from './services';
import { isISODate, toISODate } from './parse/dates';

/** "https://www.ChatGPT.com/c/1" or "chatgpt.com" → "chatgpt.com". */
export function normaliseDomain(input: string | undefined): string | undefined {
  if (!input) return undefined;
  let host = input.trim().toLowerCase();
  try {
    host = new URL(host.includes('://') ? host : `https://${host}`).hostname;
  } catch {
    return undefined;
  }
  host = host.replace(/^www\./, '').replace(/\.$/, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || host.length > 253) return undefined;
  return host;
}

/** Best guess at the service's site: known catalog, then the cancel link's host. */
export function domainForTrial(t: Pick<Trial, 'serviceDomain' | 'serviceName' | 'cancelUrl'>): string | undefined {
  return (
    normaliseDomain(t.serviceDomain) ??
    normaliseDomain(findService(t.serviceName)?.domain) ??
    normaliseDomain(t.cancelUrl)
  );
}

/** Host permissions to request for one domain and its subdomains. */
export function originsFor(domain: string): string[] {
  return [`https://${domain}/*`, `https://*.${domain}/*`];
}

export function hostMatchesDomain(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, '');
  return h === domain || h.endsWith(`.${domain}`);
}

/** Usage is counted from sign-up until the end of the renewal day. */
export function isCounting(t: Trial, now: Date): boolean {
  if (!t.usageTracking || !t.serviceDomain) return false;
  return toISODate(now) <= t.renewalDate;
}

/** Returns the trial's new usage days after a visit to `host`, or undefined if it does not count. */
export function recordVisit(t: Trial, host: string, now: Date): string[] | undefined {
  if (!isCounting(t, now) || !hostMatchesDomain(host, t.serviceDomain!)) return undefined;
  const today = toISODate(now);
  const start = isISODate(t.createdAt?.slice(0, 10)) ? toISODate(new Date(t.createdAt)) : today;
  if (today < start) return undefined;
  const days = t.usageDays ?? [];
  if (days.includes(today)) return undefined;
  return [...days, today].sort();
}

/** "You used it on 41 days." for the decision prompt; undefined when not counting. */
export function usageLine(t: Trial): string | undefined {
  if (!t.usageTracking) return undefined;
  const n = t.usageDays?.length ?? 0;
  if (n === 0) return 'You have not used it since you started.';
  return `You used it on ${n} day${n === 1 ? '' : 's'}.`;
}

/** Domains whose visits should be counted right now. */
export function domainsToCount(trials: Trial[], now: Date): string[] {
  return [...new Set(trials.filter((t) => isCounting(t, now)).map((t) => t.serviceDomain!))].sort();
}
