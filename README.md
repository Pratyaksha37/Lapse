# Lapse

Lapse is a browser extension that catches a free trial or AutoPay mandate the moment you sign up, and makes sure you decide whether to keep it before any money moves. It is built first for India, where most trials run on UPI AutoPay and card e-mandates.

## Features

- **Spots trials at checkout** on Razorpay, Cashfree, PhonePe PG, Stripe Checkout and Google Play, and explains the terms in plain words: trial length, price after the trial, and how much the mandate allows. The banner never blocks payment.
- **One-click tracking** with details you can edit, or add a trial by hand from the popup.
- **Reminders before renewal:** a prompt three days ahead and a final one the day before, with Keep it / Cancel it buttons. Reminders missed while the browser was closed show on the next start.
- **Cancel guide:** the service's cancel page, then the steps to revoke the mandate in Google Pay, PhonePe, Paytm or BHIM.
- **Don't cancel yet:** a warning when cancelling early would end the free period straight away.
- **Calendar backup** through a Google Calendar link or an `.ics` file, so reminders arrive even with the browser closed.
- **Usage counts (opt-in):** "You used it on 41 days. Keep it for ₹399 a month?"
- **Outcomes:** after renewal, mark whether you kept it, cancelled it or were charged by mistake.
- **Bank statement scan:** finds repeating debits and AutoPay mandates in a statement PDF, including password-protected ones, read entirely on the device.
- **Yearly recap:** money spent, what you kept, what you cancelled, and money not wasted.
- **Cancel ratings:** rate how hard cancelling was. Sharing these anonymously is opt-in. The shared map has no server yet, so reports stay on the device, where you can see exactly what would be sent.

## Development

```bash
npm install
npm run dev          # Chrome with hot reload
npm run dev:firefox  # Firefox
npm test             # unit tests (Vitest)
npm run test:e2e     # builds a test version and drives it in Chromium (Playwright)
npm run build        # production build in .output/chrome-mv3
npm run zip          # store-ready zip
```

To load the build, open `chrome://extensions`, turn on Developer mode, and load `.output/chrome-mv3` as an unpacked extension.

## Testing

- **Unit tests** cover parsing, detection against saved checkout pages, reminder timing (including daylight-saving changes), statement parsing, storage and message handling.
- **End-to-end tests** load the built extension in Chromium. They serve the checkout pages at their real provider URLs so content-script matching works as in production. They cover the banner, tracking, the popup, real alarms firing real notifications, the cancel guide, calendar export, usage counts, statement import and the recap.

The checkout pages in `tests/fixtures` are synthetic. The statement PDFs are produced by `node scripts/make-statement-pdfs.mjs`.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Keeps tracked trials on the device |
| `alarms` | Schedules reminders, because background workers sleep when idle |
| `notifications` | Shows the renewal prompt |
| `activeTab`, `scripting` | "Check this page" on a site outside the supported list, for that page only |
| Content script on supported payment domains | Reads checkout terms |
| Optional host access, one domain at a time | Only when you choose to count visits for a trial. It is given back when counting stops, the trial is removed or it renews |

## Privacy

Lapse has no account and no server. Everything it records stays in `chrome.storage.local` on your device. Content scripts read only the visible terms on a short list of payment pages and never read input fields, so card numbers, UPI PINs, OTPs and CVVs are never seen. Bank statements are read in the browser and never stored or uploaded.
