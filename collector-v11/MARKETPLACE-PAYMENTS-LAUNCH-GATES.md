# Marketplace payments: launch gates

## Current repository state

The app has a marketplace UI and a browser client that calls `/api/marketplace/*`. This repository does not contain those marketplace API routes, a payment-provider integration, or a persistent order/payment ledger. `server.js` serves the UI and AI endpoints only. No live payment, seller payout, refund, or dispute flow can be completed from this codebase today.

The UI therefore fails closed. It allows browsing when the marketplace API says it is enabled, but seller onboarding, listing publication, checkout, and buyer delivery confirmation stay disabled unless the status response explicitly includes all capabilities below. This browser-side gate is a usability safeguard, not an authorization boundary; the API must enforce the same checks.

## Marketplace status contract

`GET /api/marketplace/status` may enable transaction controls only when it returns:

```json
{
  "enabled": true,
  "countryCurrencies": [{ "country": "RO", "currency": "RON" }],
  "paymentCapabilities": {
    "checkout": true,
    "sellerOnboarding": true,
    "payouts": true,
    "webhooks": true,
    "refunds": true,
    "disputes": true
  }
}
```

Every capability must be backed by working server configuration and verified tests. Missing, false, or malformed fields keep transaction controls disabled.

## Server-side work required before accepting orders

- Integrate a marketplace-capable payment provider using server-only secrets and verified seller onboarding. Confirm supported seller countries and payout currencies with the provider.
- Store orders and payment state durably. Compute item, shipping, commission, processor fees, currency, and payout from server-owned listing data; never trust totals or fee amounts sent by the browser.
- Enforce idempotency for order creation, payment webhooks, refunds, and payouts. Verify webhook signatures and reconcile asynchronous provider state before changing the order ledger.
- Define seller payout timing, delivery evidence, buyer non-response timeout, cancellation, refund, chargeback, and dispute policies. Buyer confirmation must not be the only server-side protection against an incorrect payout.
- Add authenticated seller/buyer ownership checks, rate limits, audit records, address retention/deletion rules, and tests for duplicate/out-of-order webhooks and partial failures.
- Keep the requested fee rule explicit: Collector commission is 2% of item price; payment-provider fees are separately deducted from seller proceeds. Confirm rounding, tax/VAT treatment, invoices, and reconciliation with the accountant.

## Manual business and launch checks

- Ask a Romanian accountant to select CAEN Rev. 3 activities and confirm company taxation, commission invoicing, seller documentation, and RO e-Factura obligations.
- Have counsel review seller terms, consumer disclosures, returns/refunds, privacy notices, DSA trader verification, and DAC7 collection/reporting responsibilities for the exact operating model.
- Start with a defined seller and shipping-country allowlist. Do not enable live animals, regulated plants, or cross-border shipments for those categories until species, welfare, carrier, customs, and destination-country rules have been checked.
- Before Google Play organization publishing, align the legal organization and Google payments profile and complete the required D-U-N-S verification.
