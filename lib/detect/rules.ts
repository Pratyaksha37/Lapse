// Text rules (detection layer 2): trial and renewal patterns in English and Hindi.

export type SignalKind = 'trial' | 'renewal' | 'mandate' | 'weakRenewal';

export interface Rule {
  kind: SignalKind;
  name: string;
  pattern: RegExp;
}

const CUR = String.raw`(?:₹|rs\.?|inr|\$|us\$|usd)`;

export const RULES: Rule[] = [
  // Trial: English
  { kind: 'trial', name: 'free trial', pattern: /\bfree[\s-]+trial\b/i },
  {
    kind: 'trial',
    name: 'free for N',
    pattern: /\bfree\s+for\s+(?:the\s+first\s+)?(?:\d+|one|a|two|three|six|twelve)\s*(?:days?|weeks?|months?|years?)\b/i,
  },
  {
    kind: 'trial',
    name: 'N days free',
    pattern: /\b(?:\d+|one|a|two|three|six|twelve)[\s-]*(?:days?|weeks?|months?|years?)\s+(?:of\s+\w+\s+)?free\b/i,
  },
  { kind: 'trial', name: 'first month free', pattern: /\bfirst\s+(?:\d+\s+)?(?:month|months|year|week)s?\s+(?:is\s+|are\s+)?free\b/i },
  { kind: 'trial', name: 'trial ends', pattern: /\btrial\s+(?:ends|period|expires)\b/i },
  { kind: 'trial', name: 'zero today', pattern: new RegExp(String.raw`${CUR}\s?0(?:\.00)?\s+(?:today|due today|for\s+(?:the\s+first\s+)?\d+)`, 'i') },
  // Trial: Hindi
  { kind: 'trial', name: 'मुफ़्त ट्रायल', pattern: /(?:मुफ़्त|मुफ्त|निःशुल्क|फ्री)\s*(?:ट्रायल|परीक्षण)/ },
  {
    kind: 'trial',
    name: 'N दिन मुफ़्त',
    pattern: /\d+\s*(?:दिन|दिनों|हफ़्ते|हफ्ते|महीने|महीनों|माह|साल)\s*(?:के\s*लिए\s*|तक\s*)?(?:मुफ़्त|मुफ्त|फ्री|निःशुल्क)/,
  },

  // Renewal: English
  { kind: 'renewal', name: 'auto-renews', pattern: /\bauto[\s-]?renew(?:s|al|ing|ed)?\b/i },
  { kind: 'renewal', name: 'renews automatically', pattern: /\brenews?\s+(?:automatically|on|every|each)\b/i },
  { kind: 'renewal', name: 'then price', pattern: new RegExp(String.raw`\bthen\s+${CUR}\s?[\d,]+`, 'i') },
  { kind: 'renewal', name: 'recurring', pattern: /\brecurring\s+(?:payment|charge|billing|debit)\b/i },
  { kind: 'renewal', name: 'billed every', pattern: /\bbilled\s+(?:monthly|yearly|annually|weekly|quarterly|every)\b/i },
  { kind: 'renewal', name: 'will be charged on', pattern: /\b(?:will\s+be\s+charged|first\s+(?:charge|payment|debit))\s+(?:on|from|starting)\b/i },
  // Renewal: Hindi
  { kind: 'renewal', name: 'स्वतः नवीनीकरण', pattern: /स्वतः\s*नवीनीकरण|अपने\s*आप\s*(?:रिन्यू|नवीनीकृत)|ऑटो[\s-]?रिन्यू/ },
  { kind: 'renewal', name: 'फिर ₹', pattern: /(?:फिर|उसके\s*बाद)\s*₹\s?[\d,]+/ },

  // Mandate: English and Hindi
  { kind: 'mandate', name: 'AutoPay', pattern: /\bauto\s?pay\b/i },
  { kind: 'mandate', name: 'mandate', pattern: /\be-?mandate\b|\bmandate\b/i },
  { kind: 'mandate', name: 'standing instruction', pattern: /\bstanding\s+instruction\b/i },
  { kind: 'mandate', name: 'max amount', pattern: /\bmax(?:imum)?\.?\s+(?:debit\s+)?(?:amount|limit)\b/i },
  { kind: 'mandate', name: 'ऑटोपे', pattern: /ऑटो\s?पे|मैंडेट|अधिदेश/ },

  // Weak renewal hints: never enough on their own.
  { kind: 'weakRenewal', name: 'cancel anytime', pattern: /\bcancel\s+(?:at\s+)?any\s?time\b|कभी\s*भी\s*रद्द/i },
  { kind: 'weakRenewal', name: 'subscription', pattern: /\bsubscri(?:be|ption)\b|सदस्यता/i },
  {
    kind: 'weakRenewal',
    name: 'per period',
    pattern: /\bper\s+(?:month|year|week)\b|\/\s?(?:mo|month|yr|year|wk)\b|प्रति\s*(?:माह|महीना|वर्ष|साल)|हर\s*महीने/i,
  },
];

export interface RuleHits {
  trial: string[];
  renewal: string[];
  mandate: string[];
  weakRenewal: string[];
}

export function runRules(text: string): RuleHits {
  const hits: RuleHits = { trial: [], renewal: [], mandate: [], weakRenewal: [] };
  for (const rule of RULES) {
    if (rule.pattern.test(text)) hits[rule.kind].push(rule.name);
  }
  return hits;
}
