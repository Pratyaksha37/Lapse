// Provider adapters (detection layer 1).
//
// Each adapter is versioned and tested against saved pages in tests/fixtures,
// because providers change their pages. Bump `version` whenever selectors or
// labels change so detections can be traced back to the adapter that made them.

export interface Adapter {
  id: string;
  label: string;
  version: number;
  /** Hostnames this adapter owns (exact match or subdomain). */
  hosts: string[];
  /** Manifest match patterns, kept narrow for store review. */
  matches: string[];
  /** Structured markers on the page that show a recurring / trial checkout. */
  markers: RegExp[];
  /**
   * Label text used by the provider for each structured field. Values are read
   * from the element that follows the label (see lib/detect/extract.ts).
   */
  labels: {
    serviceName?: RegExp;
    amount?: RegExp;
    mandateMax?: RegExp;
    frequency?: RegExp;
    validUntil?: RegExp;
    firstCharge?: RegExp;
  };
  /** CSS selectors for the merchant / product name, tried in order. */
  serviceSelectors: string[];
}

export const ADAPTERS: Adapter[] = [
  {
    id: 'razorpay',
    label: 'Razorpay',
    version: 1,
    hosts: ['checkout.razorpay.com', 'api.razorpay.com', 'pages.razorpay.com', 'rzp.io'],
    matches: [
      'https://checkout.razorpay.com/*',
      'https://api.razorpay.com/*',
      'https://pages.razorpay.com/*',
      'https://rzp.io/*',
    ],
    markers: [/\bsubscription\b/i, /\brecurring\s+payment\b/i, /\bauto\s?pay\b/i, /\bmandate\b/i],
    labels: {
      serviceName: /^(?:merchant|business)\s*name$/i,
      amount: /^(?:plan\s+amount|amount|subscription\s+amount|recurring\s+amount)$/i,
      mandateMax: /^(?:max(?:imum)?\.?\s+amount|max(?:imum)?\.?\s+debit|autopay\s+limit)$/i,
      frequency: /^(?:frequency|billing\s+cycle|billing\s+frequency)$/i,
      validUntil: /^(?:valid\s+(?:till|until|upto)|expires\s+on|end\s+date|mandate\s+validity)$/i,
      firstCharge: /^(?:first\s+(?:charge|debit|payment)(?:\s+on)?|starts?\s+on|start\s+date)$/i,
    },
    serviceSelectors: ['[data-testid="merchant-name"]', '#merchant-name', '.merchant-name', 'header h1'],
  },
  {
    id: 'cashfree',
    label: 'Cashfree',
    version: 1,
    hosts: ['payments.cashfree.com', 'sdk.cashfree.com'],
    matches: ['https://payments.cashfree.com/*', 'https://sdk.cashfree.com/*'],
    markers: [/\bsubscription\b/i, /\bauthori[sz]e\s+mandate\b/i, /\be-?mandate\b/i, /\bauto\s?pay\b/i],
    labels: {
      serviceName: /^(?:merchant|paying\s+to|business)$/i,
      amount: /^(?:recurring\s+amount|subscription\s+amount|plan\s+amount|amount)$/i,
      mandateMax: /^(?:max(?:imum)?\.?\s+amount|max(?:imum)?\.?\s+debit\s+amount)$/i,
      frequency: /^(?:frequency|debit\s+frequency|billing\s+cycle)$/i,
      validUntil: /^(?:expiry|expires\s+on|valid\s+(?:till|until)|mandate\s+end\s+date)$/i,
      firstCharge: /^(?:first\s+(?:charge|debit)(?:\s+date)?|first\s+debit\s+on|start\s+date)$/i,
    },
    serviceSelectors: ['[data-testid="merchant-name"]', '.merchant-name', 'header h1'],
  },
  {
    id: 'phonepe',
    label: 'PhonePe PG',
    version: 1,
    hosts: ['mercury.phonepe.com', 'mercury-t2.phonepe.com', 'api.phonepe.com'],
    matches: [
      'https://mercury.phonepe.com/*',
      'https://mercury-t2.phonepe.com/*',
      'https://api.phonepe.com/*',
    ],
    markers: [/\bauto\s?pay\b/i, /\bmandate\b/i, /\bsubscription\b/i],
    labels: {
      serviceName: /^(?:merchant|paying\s+to|business\s+name)$/i,
      amount: /^(?:amount|subscription\s+amount|recurring\s+amount)$/i,
      mandateMax: /^(?:max(?:imum)?\.?\s+amount|autopay\s+limit)$/i,
      frequency: /^(?:frequency|debit\s+frequency)$/i,
      validUntil: /^(?:valid\s+(?:till|until)|expires\s+on|end\s+date)$/i,
      firstCharge: /^(?:first\s+(?:debit|charge)(?:\s+on)?|start\s+date)$/i,
    },
    serviceSelectors: ['[data-testid="merchant-name"]', '.merchant-name', 'header h1'],
  },
  {
    id: 'stripe',
    label: 'Stripe Checkout',
    version: 1,
    hosts: ['checkout.stripe.com', 'buy.stripe.com'],
    matches: ['https://checkout.stripe.com/*', 'https://buy.stripe.com/*'],
    markers: [/\bdays?\s+free\b/i, /\bthen\s+[^\n]*\bper\s+(?:month|year|week)\b/i, /\bsubscribe\b/i, /\btrial\b/i],
    labels: {
      amount: /^(?:total\s+after\s+trial|due\s+after\s+trial)$/i,
      firstCharge: /^(?:trial\s+ends|first\s+payment|billing\s+starts)$/i,
    },
    serviceSelectors: [
      '[data-testid="product-summary-name"]',
      '[data-testid="business-name"]',
      '.ProductSummary-name',
      'h1',
    ],
  },
  {
    id: 'googleplay',
    label: 'Google Play',
    version: 1,
    hosts: ['play.google.com'],
    matches: ['https://play.google.com/*'],
    markers: [/\bfree\s+trial\b/i, /\bsubscribe\b/i, /\bsubscription\b/i],
    labels: {
      amount: /^(?:price|then|after\s+trial)$/i,
      firstCharge: /^(?:starting|billing\s+starts|first\s+charge)$/i,
    },
    serviceSelectors: ['[data-testid="sku-title"]', '[itemprop="name"]', 'h1'],
  },
];

/** Generic text-rule "adapter", used on pages the user explicitly asks Lapse to check. */
export const TEXT_ADAPTER = { id: 'text', label: 'Text rules', version: 1 } as const;

export function hostMatches(hostname: string, host: string): boolean {
  return hostname === host || hostname.endsWith(`.${host}`);
}

export function findAdapter(url: string): Adapter | undefined {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  return ADAPTERS.find((a) => a.hosts.some((h) => hostMatches(hostname, h)));
}

/** All match patterns for the content script manifest entry. */
export const CONTENT_MATCHES: string[] = ADAPTERS.flatMap((a) => a.matches);
