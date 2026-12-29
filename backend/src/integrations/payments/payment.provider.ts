import type { PaymentProviderCode, PaymentStatus } from '@prisma/client';

export interface CreateCheckoutInput {
  userId: string;
  planCode: 'FREE' | 'PRO';
  amountPkr: number;
  idempotencyKey: string;
}

export interface CheckoutSessionResult {
  provider: PaymentProviderCode;
  providerRef: string;
  status: PaymentStatus;
  redirectUrl: string | null;
  message: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  providerRef?: string;
  status?: PaymentStatus;
}

/**
 * Provider-independent Pakistan payment abstraction.
 * Live merchant gateways (JazzCash, Easypaisa, Bank Transfer) are NOT activated yet.
 */
export interface PaymentProvider {
  readonly code: PaymentProviderCode;
  readonly isLive: boolean;
  createCheckout(input: CreateCheckoutInput): Promise<CheckoutSessionResult>;
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: string): Promise<WebhookVerificationResult>;
}

export class StubPaymentProvider implements PaymentProvider {
  readonly code: PaymentProviderCode = 'STUB';
  readonly isLive = false;

  async createCheckout(input: CreateCheckoutInput): Promise<CheckoutSessionResult> {
    return {
      provider: 'STUB',
      providerRef: `stub_${input.idempotencyKey}`,
      status: 'PENDING',
      redirectUrl: null,
      message: 'Billing is not active yet. No real transaction was processed.',
    };
  }

  async verifyWebhook(): Promise<WebhookVerificationResult> {
    return { valid: false };
  }
}
