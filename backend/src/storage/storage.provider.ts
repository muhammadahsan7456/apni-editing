export interface SignedUrlResult {
  url: string;
  method: 'PUT' | 'GET';
  expiresAt: string;
  headers?: Record<string, string>;
}

export interface ObjectStorageProvider {
  readonly name: string;
  createSignedUploadUrl(key: string, mimeType: string, sizeBytes: number): Promise<SignedUrlResult>;
  createSignedDownloadUrl(key: string, fileName: string): Promise<SignedUrlResult>;
  deleteObject(key: string): Promise<void>;
}
