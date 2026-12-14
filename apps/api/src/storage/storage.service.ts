import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver = (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3';
  private readonly localDir = join(process.cwd(), process.env.UPLOAD_DIR ?? './uploads');
  private readonly bucket = process.env.S3_BUCKET ?? '';

  private s3: S3Client | null = null;

  onModuleInit(): void {
    if (this.driver === 's3') {
      const required = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];
      const missing = required.filter((key) => !process.env[key]);

      if (missing.length > 0) {
        throw new Error(
          `STORAGE_DRIVER=s3, але не задані змінні: ${missing.join(', ')}`,
        );
      }

      this.s3 = new S3Client({
        region: process.env.S3_REGION ?? 'auto',
        endpoint: process.env.S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID!,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
        },
      });

      this.logger.log(`Сховище: S3-сумісне (${process.env.S3_ENDPOINT})`);
    } else {
      this.logger.log(`Сховище: локальний диск (${this.localDir})`);
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return key;
    }

    const path = join(this.localDir, key);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, body);
    return key;
  }

  async remove(key: string): Promise<void> {
    try {
      if (this.driver === 's3') {
        await this.s3!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      } else {
        await unlink(join(this.localDir, key));
      }
    } catch (error) {
      this.logger.warn(`Не вдалося видалити ${key}: ${String(error)}`);
    }
  }

  get isLocal(): boolean {
    return this.driver === 'local';
  }
}

export function publicUrl(key: string | null): string | null {
  if (!key) return null;
  const base = process.env.PUBLIC_UPLOADS_BASE ?? '/uploads';
  return `${base.replace(/\/$/, '')}/${key}`;
}
