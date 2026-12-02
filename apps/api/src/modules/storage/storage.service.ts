import { Global, Inject, Injectable, Module, ServiceUnavailableException } from '@nestjs/common';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { ENV, type Env } from '../../config/env';

export const IMAGE_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
} as const;
export type ImageContentType = keyof typeof IMAGE_CONTENT_TYPES;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * S3-compatible object storage (AWS S3 or Cloudflare R2). Clients upload
 * directly with short-lived presigned PUT URLs; the API then confirms the
 * object exists with the declared type and size before attaching it.
 */
@Injectable()
export class StorageService {
  private client?: S3Client;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
      this.client = new S3Client({
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT,
        forcePathStyle: !!env.S3_ENDPOINT,
        credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
      });
    }
  }

  get configured(): boolean {
    return !!this.client;
  }

  private require(): S3Client {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'STORAGE_NOT_CONFIGURED',
        message: 'Object storage is not configured. Set S3_* environment variables (see docs/deployment/configuration.md).',
      });
    }
    return this.client;
  }

  async presignImageUpload(prefix: string, contentType: ImageContentType, sizeBytes: number) {
    const client = this.require();
    const key = `${prefix}/${randomUUID()}.${IMAGE_CONTENT_TYPES[contentType]}`;
    const url = await getSignedUrl(
      client,
      new PutObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key, ContentType: contentType, ContentLength: sizeBytes }),
      { expiresIn: 600 },
    );
    return { key, uploadUrl: url, expiresIn: 600, headers: { 'Content-Type': contentType } };
  }

  /** Returns the object's metadata or null if it does not exist. */
  async head(key: string): Promise<{ contentType?: string; size?: number } | null> {
    const client = this.require();
    try {
      const r = await client.send(new HeadObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
      return { contentType: r.ContentType, size: r.ContentLength };
    } catch {
      return null;
    }
  }

  publicUrl(key: string): string {
    const base = this.env.S3_PUBLIC_BASE_URL ?? `${this.env.S3_ENDPOINT}/${this.env.S3_BUCKET}`;
    return `${base.replace(/\/$/, '')}/${key}`;
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
