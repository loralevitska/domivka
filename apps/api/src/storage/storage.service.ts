import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  СХОВИЩЕ ФАЙЛІВ — два драйвери за одним інтерфейсом
 *
 *  ── ЧОМУ ЦЕ ВЗАГАЛІ ПОТРІБНО ──────────────────────────────────────────────
 *  Локально фото зручно класти на диск. Але на більшості хостингів (Render,
 *  Railway, Fly без volume, будь-який serverless) файлова система
 *  **ЕФЕМЕРНА**: контейнер створюється з нуля при кожному деплої й при
 *  кожному перезапуску. База переживе — вона окремий сервіс. А всі фото
 *  зникнуть, і в БД лишаться шляхи, які ведуть у нікуди.
 *
 *  Це класична пастка першого деплою, і ловляться на ній усі.
 *
 *  💡 ФОРМУЛЮВАННЯ ДЛЯ СПІВБЕСІДИ:
 *  «Користувацькі файли не можна тримати на диску інстансу: у контейнерному
 *   середовищі диск ефемерний, а інстансів може бути кілька — і другий не
 *   побачить того, що записав перший. Файли йдуть в обʼєктне сховище (S3, R2,
 *   GCS), у базі лишається тільки ключ.»
 *
 *  ── ЧОМУ САМЕ ІНТЕРФЕЙС, А НЕ ПРОСТО S3 ──────────────────────────────────
 *  Локальна розробка не має вимагати акаунта в хмарі. `STORAGE_DRIVER=local`
 *  пише на диск, `s3` — у Cloudflare R2. Бізнес-логіка про це не знає:
 *  вона викликає `put()` і отримує ключ.
 *
 *  ── ЧОМУ R2, А НЕ S3 ─────────────────────────────────────────────────────
 *  R2 — S3-сумісний API (той самий SDK), 10 ГБ безкоштовно, і головне:
 *  **нульова плата за вихідний трафік**. У класичного S3 саме egress і
 *  з'їдає бюджет, коли фото починають дивитись з телефонів.
 * ═════════════════════════════════════════════════════════════════════════════
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver = (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3';
  private readonly localDir = join(process.cwd(), process.env.UPLOAD_DIR ?? './uploads');
  private readonly bucket = process.env.S3_BUCKET ?? '';

  private s3: S3Client | null = null;

  onModuleInit(): void {
    if (this.driver === 's3') {
      // Перевіряємо конфіг на СТАРТІ, а не при першому завантаженні фото.
      // Падати треба голосно й одразу: краще застосунок не підніметься,
      // ніж підніметься й зламається через тиждень, коли хтось спробує
      // додати фото. Це принцип fail fast.
      const required = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];
      const missing = required.filter((key) => !process.env[key]);

      if (missing.length > 0) {
        throw new Error(
          `STORAGE_DRIVER=s3, але не задані змінні: ${missing.join(', ')}`,
        );
      }

      this.s3 = new S3Client({
        // R2 не має регіонів у звичному сенсі, але SDK вимагає значення.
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

  /**
   * Кладе файл і повертає його КЛЮЧ (не URL).
   *
   * ⚠️ У базі зберігаємо саме ключ, а не повний URL. Інакше при переїзді
   * на інший домен/CDN усі старі записи стануть биті. Публічний URL
   * збирається на межі API — див. items/item.mapper.ts.
   */
  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          // Фото не змінюються (ім'я — випадковий UUID), тому кешувати
          // можна агресивно. Це прибирає більшість повторних запитів
          // і робить застосунок швидким на мобільному інтернеті.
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

  /**
   * Видаляє файл. Помилку ковтаємо свідомо: якщо файл уже зник, це не привід
   * ламати видалення речі. Втрачений «сирітський» файл — менша біда, ніж
   * запис у БД, який неможливо видалити.
   */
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

/**
 * Ключ → публічний URL.
 *
 * Виніс окремою функцією (а не методом сервісу), бо потрібен у маперах,
 * куди тягнути весь сервіс було б надлишково.
 *
 *   local:  '/uploads'                        → /uploads/photos/abc.webp
 *   R2:     'https://pub-xxxx.r2.dev'         → https://pub-xxxx.r2.dev/photos/abc.webp
 */
export function publicUrl(key: string | null): string | null {
  if (!key) return null;
  const base = process.env.PUBLIC_UPLOADS_BASE ?? '/uploads';
  return `${base.replace(/\/$/, '')}/${key}`;
}
