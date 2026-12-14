import {
  BadRequestException,
  Controller,
  Logger,
  Post,
  UnprocessableEntityException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

import { StorageService, publicUrl } from '../storage/storage.service';

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_SIZE_MB ?? 12);

const FULL_SIZE = 1600;
const THUMB_SIZE = 400;

@Controller('uploads')
export class UploadsController {
  private readonly logger = new Logger(UploadsController.name);

  constructor(private readonly storage: StorageService) {}

  @Post('photo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_UPLOAD_MB * 1024 * 1024,
        files: 1,
      },
      fileFilter: (_req, file, callback) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
        callback(null, allowed.includes(file.mimetype));
      },
    }),
  )
  async upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException({
        error: 'NO_FILE',
        message: 'Файл не надіслано або формат не підтримується (потрібне зображення)',
      });
    }

    const id = randomUUID();
    const key = `photos/${id}.webp`;
    const thumbKey = `photos/${id}_thumb.webp`;

    try {
      const image = sharp(file.buffer, { failOn: 'error' });
      const metadata = await image.metadata();

      if (!metadata.width || !metadata.height) {
        throw new Error('немає розмірів — це не зображення');
      }

      if (metadata.width * metadata.height > 80_000_000) {
        throw new UnprocessableEntityException({
          error: 'IMAGE_TOO_LARGE',
          message: 'Зображення завелике за роздільною здатністю',
        });
      }

      const [full, thumb] = await Promise.all([
        sharp(file.buffer)
          .rotate()
          .resize(FULL_SIZE, FULL_SIZE, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer(),

        sharp(file.buffer)
          .rotate()
          .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover' })
          .webp({ quality: 70 })
          .toBuffer(),
      ]);

      await Promise.all([
        this.storage.put(key, full, 'image/webp'),
        this.storage.put(thumbKey, thumb, 'image/webp'),
      ]);

      this.logger.log(
        `Фото ${id}: ${Math.round(file.size / 1024)} КБ → ${Math.round(full.length / 1024)} КБ ` +
          `(${metadata.format}, ${metadata.width}×${metadata.height})`,
      );

      return {
        photoPath: key,
        url: publicUrl(key),
        thumbUrl: publicUrl(thumbKey),
      };
    } catch (error) {
      if (error instanceof UnprocessableEntityException) throw error;

      const isHeic = /heic|heif/i.test(file.mimetype);

      throw new UnprocessableEntityException({
        error: isHeic ? 'HEIC_NOT_SUPPORTED' : 'BAD_IMAGE',
        message: isHeic
          ? 'Формат HEIC не підтримується. На айфоні: Налаштування → Камера → Формати → «Найсумісніші», або надішліть фото як JPEG.'
          : 'Не вдалося обробити зображення — можливо, файл пошкоджений',
      });
    }
  }
}
