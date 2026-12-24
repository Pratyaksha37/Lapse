// Known services: cancel pages and quirks. The user can always edit the link.

export interface KnownService {
  name: string;
  /** Lower-case fragments that identify the service in a merchant or plan name. */
  aliases: string[];
  /** The service's own domain. */
  domain: string;
  cancelUrl: string;
  /** Cancelling during the free period ends it immediately. */
  cancelEndsFreePeriod?: boolean;
}

export const KNOWN_SERVICES: KnownService[] = [
  {
    name: 'ChatGPT',
    aliases: ['chatgpt', 'openai'],
    domain: 'chatgpt.com',
    cancelUrl: 'https://chatgpt.com/#settings/Account',
    cancelEndsFreePeriod: true,
  },
  { name: 'Perplexity', aliases: ['perplexity'], domain: 'perplexity.ai', cancelUrl: 'https://www.perplexity.ai/settings/account' },
  { name: 'Google Gemini', aliases: ['gemini', 'google one'], domain: 'one.google.com', cancelUrl: 'https://one.google.com/' },
  { name: 'Spotify', aliases: ['spotify'], domain: 'spotify.com', cancelUrl: 'https://www.spotify.com/account/subscription/' },
  { name: 'Netflix', aliases: ['netflix'], domain: 'netflix.com', cancelUrl: 'https://www.netflix.com/cancelplan' },
  { name: 'YouTube Premium', aliases: ['youtube'], domain: 'youtube.com', cancelUrl: 'https://www.youtube.com/paid_memberships' },
  { name: 'Amazon Prime', aliases: ['amazon prime', 'prime video'], domain: 'amazon.in', cancelUrl: 'https://www.amazon.in/mc' },
];

/** Google Play's own subscriptions page, for anything bought through Play. */
export const GOOGLE_PLAY_SUBSCRIPTIONS = 'https://play.google.com/store/account/subscriptions';

export function findService(name: string | undefined): KnownService | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase();
  return KNOWN_SERVICES.find((s) => s.aliases.some((a) => n.includes(a)));
}

/** Best guess at the cancel page for a detected trial. */
export function guessCancelUrl(serviceName: string | undefined, provider?: string): string | undefined {
  return findService(serviceName)?.cancelUrl ?? (provider === 'googleplay' ? GOOGLE_PLAY_SUBSCRIPTIONS : undefined);
}
