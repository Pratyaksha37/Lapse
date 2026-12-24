// Shared cancel map: anonymised, opt-in records of how to cancel each
// service and how hard it was.
//
// There is no server yet. The client below is a stub: it never sends anything.
// Opted-in reports wait in an outbox on the device, where the user can see
// exactly what would be sent, and are only sent once a real endpoint exists
// and the user is still opted in.
import type { Difficulty, Trial, UpiAppId } from './types';
import { findService } from './services';

export interface CancelReport {
  /** Canonical service name ("Spotify"), or the user's name for it, lower-cased. */
  service: string;
  /** Cancel page origin and path, without query strings or account-specific parts. */
  cancelPage?: string;
  difficulty: Difficulty;
  /** Free-text tip, scrubbed of emails, phone numbers, long numbers and links. */
  steps?: string;
  /** UPI app used to revoke the mandate, if any. */
  revokedVia?: UpiAppId;
  /** Month only (YYYY-MM): no exact time. */
  month: string;
}

export interface CancelMapEntry {
  service: string;
  cancelPage?: string;
  ratings: Record<Difficulty, number>;
  tips: string[];
}

export interface CancelMapClient {
  /** False until a shared map service exists. */
  readonly live: boolean;
  submit(reports: CancelReport[]): Promise<{ sent: number }>;
  lookup(service: string): Promise<CancelMapEntry | undefined>;
}

/** No shared map service exists yet, so there is no endpoint. */
export const CANCEL_MAP_ENDPOINT: string | undefined = undefined;

/** Stub client: sends nothing and knows nothing. Replace once the service exists. */
export const stubCancelMapClient: CancelMapClient = {
  live: false,
  async submit() {
    return { sent: 0 };
  },
  async lookup() {
    return undefined;
  },
};

export function canonicalService(name: string): string {
  return findService(name)?.name ?? name.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 60);
}

/** Keeps origin and path; drops query strings, and fragments unless they are plain words (#settings/Account). */
export function scrubCancelPage(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
    // Path segments with digits or long tokens may identify an account: drop them.
    const path = u.pathname
      .split('/')
      .filter((seg) => seg && !/\d/.test(seg) && seg.length <= 30)
      .join('/');
    const hash = /^#[A-Za-z/_-]{1,40}$/.test(u.hash) ? u.hash : '';
    return `${u.origin}/${path}${path && u.pathname.endsWith('/') ? '/' : ''}${hash}`;
  } catch {
    return undefined;
  }
}

/** Removes anything that could identify the user from a free-text tip. */
export function scrubText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const clean = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b[\w.-]+@[a-z]+\b/gi, '[upi id]')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\+?\d[\d\s-]{6,}\d/g, '[number]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  return clean || undefined;
}

export function toReport(
  t: Pick<Trial, 'serviceName' | 'cancelUrl'>,
  difficulty: Difficulty,
  steps: string | undefined,
  revokedVia: UpiAppId | undefined,
  now: Date = new Date(),
): CancelReport {
  const r: CancelReport = {
    service: canonicalService(t.serviceName),
    cancelPage: scrubCancelPage(t.cancelUrl),
    difficulty,
    steps: scrubText(steps),
    revokedVia,
    month: now.toISOString().slice(0, 7),
  };
  for (const k of Object.keys(r) as (keyof CancelReport)[]) if (r[k] === undefined) delete r[k];
  return r;
}
