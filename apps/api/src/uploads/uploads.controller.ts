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

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ЗАВАНТАЖЕННЯ ФОТО: приймаємо, перевіряємо, стискаємо, кладемо у сховище
 *
 *  ── ЧОМУ memoryStorage, А НЕ diskStorage ─────────────────────────────────
 *  Файл усе одно треба прогнати через sharp, а результат покласти в R2 —
 *  проміжний запис на диск був би зайвим кроком (і не працював би там, де
 *  диска фактично немає). Ліміт розміру тримає споживання памʼяті під
 *  контролем: 12 МБ на запит, один файл за раз.
 *
 *  ⚠️ Це свідомий трейд-оф. Якби файли були по 500 МБ, memoryStorage поклав
 *  би процес, і правильним рішенням був би стрім напряму у сховище
 *  (multipart upload) або presigned URL, щоб файл ішов у R2 повз наш сервер.
 *  Уміти назвати цю межу — і є різниця між «працює» і «розумію, чому працює».
 *
 *  ── НАВІЩО СТИСКАТИ ──────────────────────────────────────────────────────
 *  Одне фото з телефона — 3–5 МБ, 12 мегапікселів. У застосунку воно
 *  показується розміром 64×64 і 128×128. Без обробки це означає:
 *   • 10 ГБ безкоштовного місця закінчаться на ~2500 фото;
 *   • сторінка списку тягне десятки мегабайтів на мобільному інтернеті;
 *   • телефон декодує кожне фото в повному розмірі — інтерфейс лагає.
 *  Після обробки: ~150–250 КБ на велике фото і ~15 КБ на мініатюру.
 *  Це в 20 разів менше місця й трафіку — за кілька рядків коду.
 *
 *  ── ЧОМУ WEBP ────────────────────────────────────────────────────────────
 *  На 25–35% менший за JPEG при тій самій якості, підтримується всіма
 *  живими браузерами (Safari — з 14-ї версії, 2020 рік).
 *
 *  ── ПРО HEIC З АЙФОНА ────────────────────────────────────────────────────
 *  iOS знімає у HEIC. У більшості випадків Safari сам конвертує його в JPEG
 *  під час завантаження через <input type="file">, і до нас доїжджає
 *  нормальний файл. Але не завжди — залежить від версії iOS і від того,
 *  звідки обрано фото.
 *  Прибудовані бінарники sharp не вміють декодувати HEIC (це ліцензійне
 *  обмеження HEVC, а не лінь розробників). Тому такий файл ми не мовчки
 *  ковтаємо, а віддаємо 422 з людською інструкцією — див. нижче.
 * ═════════════════════════════════════════════════════════════════════════════
 */

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_SIZE_MB ?? 12);

/** Довша сторона великого фото. 1600 вистачає для перегляду на будь-якому екрані. */
const FULL_SIZE = 1600;
/** Мініатюра для списків і карток. */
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
        // Білий список, не чорний. Чорний завжди неповний: завжди знайдеться
        // формат, про який ти не подумала.
        //
        // ⚠️ І одразу чесно: mimetype приходить ВІД КЛІЄНТА і може брехати.
        // Це лише перший, дешевий фільтр. Справжня перевірка — нижче:
        // sharp намагається реально розпарсити картинку, і якщо це
        // перейменований .php, він просто впаде. Ось це і є перевірка
        // за вмістом, а не за назвою.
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
      // ── ПЕРЕВІРКА ЗА ВМІСТОМ ──────────────────────────────────────────
      // sharp читає заголовок файлу. Якщо це не картинка — кине помилку
      // ще до будь-якої обробки. Саме так і перевіряють файли: за
      // магічними байтами, а не за розширенням і не за заявленим MIME.
      const image = sharp(file.buffer, { failOn: 'error' });
      const metadata = await image.metadata();

      if (!metadata.width || !metadata.height) {
        throw new Error('немає розмірів — це не зображення');
      }

      // Захист від «декомпресійної бомби»: файл на 200 КБ може розпаковуватись
      // у зображення 50000×50000, і це 10 ГБ памʼяті. Реальна DoS-атака
      // на будь-який сервіс, що обробляє картинки.
      if (metadata.width * metadata.height > 80_000_000) {
        throw new UnprocessableEntityException({
          error: 'IMAGE_TOO_LARGE',
          message: 'Зображення завелике за роздільною здатністю',
        });
      }

      const [full, thumb] = await Promise.all([
        sharp(file.buffer)
          // withoutEnlargement — не розтягувати маленькі фото до 1600.
          // Інакше картинка 300×300 стане розмитою й важчою за оригінал.
          .rotate() // застосувати EXIF-орієнтацію, інакше фото з телефона лежатиме боком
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

      // ⚠️ EXIF (у тому числі GPS-координати) не переноситься: sharp за
      // замовчуванням не копіює метадані у вихідний файл. Це саме те, що
      // треба — інакше фото шухляди в спальні несло б точні координати
      // квартири кожному, хто його відкриє.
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
