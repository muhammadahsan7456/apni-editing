import { describe, expect, it } from 'vitest';
import { LocalSignedStorageProvider } from '../src/storage/local-storage.provider';
import { StubPaymentProvider } from '../src/integrations/payments/payment.provider';
import { GoogleAiStubProvider } from '../src/integrations/ai/ai.provider';

describe('Provider abstractions (unit)', () => {
  it('generates signed upload and download URLs without cloud credentials', async () => {
    const provider = new LocalSignedStorageProvider('test-secret');
    const up = await provider.createSignedUploadUrl('users/u1/test.mp4', 'video/mp4', 1024);
    expect(up.method).toBe('PUT');
    expect(up.url).toContain('sig=');

    const dl = await provider.createSignedDownloadUrl('users/u1/test.mp4', 'test.mp4');
    expect(dl.method).toBe('GET');
    expect(dl.url).toContain('sig=');
  });

  it('keeps Pakistan payment provider in stub mode with no live transactions', async () => {
    const pay = new StubPaymentProvider();
    expect(pay.isLive).toBe(false);
    const res = await pay.createCheckout({
      userId: 'u1',
      planCode: 'PRO',
      amountPkr: 1500,
      idempotencyKey: 'idem-1',
    });
    expect(res.provider).toBe('STUB');
    expect(res.status).toBe('PENDING');
    expect(res.redirectUrl).toBeNull();
  });

  it('falls back gracefully when Google AI API key is absent', async () => {
    const ai = new GoogleAiStubProvider(undefined);
    expect(ai.configured).toBe(false);
    const out = await ai.summarizeTranscript('hello');
    expect(out.ok).toBe(false);
    expect(out.usedFallback).toBe(true);
  });
});
