# Pakistan Payment Integration Plan (Future — Not Active)

> **Status:** Architecture & schema prepared (`SubscriptionPlan`, `UserSubscription`, `PaymentTransaction`, `RefundRecord`, `PaymentProvider` interface, `StubPaymentProvider`). **No live payment gateway is active, no merchant accounts are connected, and billing is disabled (`billingActive: false`).**

## Target Pakistani Providers
1. **JazzCash** — Mobile Wallet & Card Checkout (REST/HTTP POST with `pp_SecureHash` HMAC-SHA256 verification).
2. **Easypaisa** — Mobile Account / OTC / Card (encrypted payload + hash verification + IPN callback).
3. **Pakistani Bank Transfers / Raast / PayFast / Safepay** — Local IBAN/Raast or card aggregator.

## Prepared Architecture
- `PaymentProvider` interface (`backend/src/integrations/payments/payment.provider.ts`) with `createCheckout()` and `verifyWebhook()`.
- **Idempotency:** `PaymentTransaction.idempotencyKey` (`@unique`) prevents double-charging on retries.
- **Webhook Security:** Every future provider implementation must verify HMAC/RSA webhook signatures against raw request bodies before updating `PaymentTransaction.status` or `UserSubscription.status`.
- **Refunds:** `RefundRecord` tracks `REQUESTED` → `APPROVED` → `PROCESSED` / `REJECTED`.

## Required Before Launch
1. Register business & merchant accounts (JazzCash / Easypaisa / PayFast).
2. Add merchant credentials to backend `.env` (`JAZZCASH_*`, `EASYPAISA_*`).
3. Implement provider adapters & webhook signature tests in `backend/src/integrations/payments/`.
4. Enable `SubscriptionPlan.isActive` for `PRO` after explicit owner approval.
