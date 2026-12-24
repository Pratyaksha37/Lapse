// Mandate-revoke steps per UPI app. Menu names change between app
// versions, so every guide ends with a search fallback.
import type { UpiAppId } from './types';

export interface UpiGuide {
  id: UpiAppId;
  name: string;
  steps: (service: string) => string[];
  help?: string;
}

export const UPI_APPS: UpiGuide[] = [
  {
    id: 'gpay',
    name: 'Google Pay',
    steps: (s) => [
      'Open Google Pay and tap your profile picture at the top right.',
      'Tap “Autopay”.',
      `Under “Active”, tap the autopay for ${s}.`,
      'Tap “Cancel autopay” and confirm.',
    ],
    help: 'https://support.google.com/pay/india/answer/10452280',
  },
  {
    id: 'phonepe',
    name: 'PhonePe',
    steps: (s) => [
      'Open PhonePe and tap your profile picture at the top left.',
      'Under “Payment Management”, tap “AutoPay”.',
      `Tap the AutoPay for ${s}.`,
      'Tap “Cancel AutoPay” and confirm in the app.',
    ],
  },
  {
    id: 'paytm',
    name: 'Paytm',
    steps: (s) => [
      'Open Paytm and tap your profile icon at the top left.',
      'Go to “Payment Settings”, then “Automatic Payments”. You can also search the app for “Automatic Payments”.',
      `Tap the UPI AutoPay for ${s}.`,
      'Tap “Cancel” or “Deactivate” and confirm.',
    ],
  },
  {
    id: 'bhim',
    name: 'BHIM',
    steps: (s) => [
      'Open BHIM and go to “Mandates” from the home screen.',
      `Find the mandate for ${s} under active or approved mandates.`,
      'Tap “Revoke” and confirm.',
    ],
  },
];

export const SEARCH_FALLBACK =
  'Menu names change between app versions. If you cannot find it, search the app for “AutoPay” or “Mandate”. Only enter your UPI PIN inside the UPI app itself, never on a website or call.';

export const CARD_MANDATE =
  'Paid by card? Card e-mandates (standing instructions) can be cancelled in your bank’s app or net banking, usually under “Standing instructions” or “E-mandates”, or by asking your bank.';

export const NON_REVOCABLE = (s: string) =>
  `This looks like a loan or debt-collection mandate. These usually cannot be cancelled from a UPI app. Contact ${s} directly to stop it.`;

export function upiGuide(id: UpiAppId | undefined): UpiGuide | undefined {
  return UPI_APPS.find((a) => a.id === id);
}
