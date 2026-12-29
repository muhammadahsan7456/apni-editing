import { createHmac } from 'node:crypto';
import type { ObjectStorageProvider, SignedUrlResult } from './storage.provider';

/**
 * Provider-independent signed-URL generator for local development & tests.
 * In production, swap with an S3/R2 provider implementing ObjectStorageProvider.
 */
export class LocalSignedStorageProvider implements ObjectStorageProvider {
  readonly name = 'local-signed';

  constructor(private readonly secret: string, private readonly baseUrl = '/api/v1/storage/mock-object') {}

  private sign(op: string, key: string, exp: number) {
    return createHmac('sha256', this.secret).update(`${op}:${key}:${exp}`).digest('hex').slice(0, 24);
  }

  async createSignedUploadUrl(key: string, mimeType: string, _sizeBytes: number): Promise<SignedUrlResult> {
    const exp = Date.now() + 15 * 60 * 1000;
    const sig = this.sign('put', key, exp);
    return {
      url: `${this.baseUrl}?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`,
      method: 'PUT',
      expiresAt: new Date(exp).toISOString(),
      headers: { 'Content-Type': mimeType },
    };
  }

  async createSignedDownloadUrl(key: string, fileName: string): Promise<SignedUrlResult> {
    const exp = Date.now() + 15 * 60 * 1000;
    const sig = this.sign('get', key, exp);
    return {
      url: `${this.baseUrl}?key=${encodeURIComponent(key)}&name=${encodeURIComponent(fileName)}&exp=${exp}&sig=${sig}`,
      method: 'GET',
      expiresAt: new Date(exp).toISOString(),
    };
  }

  async deleteObject(_key: string): Promise<void> {
    // No-op in local metadata-only dev mode
  }
}
