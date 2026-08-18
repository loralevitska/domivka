import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { json, urlencoded, type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ТОЧКА ВХОДУ БЕКЕНДУ
 *
 *  Тут зібрано те, що на співбесіді називають «шар транспорту» — усе, що
 *  відбувається з запитом ДО того, як він дійде до бізнес-логіки.
 *
 *  Саме цей шар ти пропустила у відповіді на питання «весь шлях від запиту
 *  до БД». Порядок такий:
 *     транспорт → автентифікація → парсинг → схема → бізнес-правила →
 *     БД → відповідь → спостережуваність
 *  Перший і останній пункти живуть у цьому файлі.
 * ─────────────────────────────────────────────────────────────────────────────
 */
async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Свій логер із рівнями. У проді 'debug' і 'verbose' зазвичай вимикають.
    logger: ['error', 'warn', 'log', 'debug'],
  });

  // ── 1. БЕЗПЕКОВІ ЗАГОЛОВКИ ────────────────────────────────────────────────
  // helmet виставляє X-Content-Type-Options, X-Frame-Options, HSTS тощо.
  // crossOriginResourcePolicy вимкнено, бо фронт на іншому порту тягне
  // з цього сервера фото з /uploads.
  app.use(helmet({ crossOriginResourcePolicy: false }));

  // ── 2. ЛІМІТ РОЗМІРУ ТІЛА ─────────────────────────────────────────────────
  // Без ліміту будь-хто може надіслати 50-мегабайтний JSON і покласти процес.
  // Це найдешевша DoS-атака у світі, і захист від неї — один рядок.
  // (Файли завантажуються окремо через multipart, у них свій ліміт —
  //  див. src/uploads/uploads.controller.ts)
  app.use(json({ limit: '256kb' }));
  app.use(urlencoded({ extended: true, limit: '256kb' }));

  // ── 3. КУКИ ───────────────────────────────────────────────────────────────
  // Токен живе в httpOnly-куці, а не в localStorage.
  // Чому: localStorage читається будь-яким JS на сторінці, тобто будь-який
  // XSS = крадіжка токена. httpOnly-куку JS прочитати не може.
  // Ціна: куки автоматично шлються браузером → потрібен захист від CSRF.
  // У нас це SameSite=Lax (див. auth.controller.ts) — достатньо для форм,
  // бо крос-сайтові POST куку не отримають.
  app.use(cookieParser());

  // ── 4. REQUEST ID — наскрізний ідентифікатор запиту ───────────────────────
  // Один із найдешевших інструментів спостережуваності: клієнт бачить
  // x-request-id у відповіді, ти шукаєш його в логах і бачиш весь шлях запиту.
  // Без цього розбір інциденту перетворюється на «а котрий із 40 000 логів наш?».
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();
    (req as Request & { requestId?: string }).requestId = requestId;
    res.setHeader('x-request-id', requestId);
    next();
  });

  // ── 5. CORS ───────────────────────────────────────────────────────────────
  // ⚠️ Типова помилка на співбесіді: думати, що CORS — це захист сервера.
  // Ні. CORS — це правило БРАУЗЕРА про те, кому віддавати відповідь.
  // curl, Postman і будь-який скрипт на CORS начхали. Захист від чужих
  // запитів — це автентифікація й авторизація, а не CORS.
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'],
    credentials: true, // без цього браузер не надішле куку
  });

  // ── 6. РОЗДАЧА ЗАВАНТАЖЕНИХ ФОТО (ТІЛЬКИ ЛОКАЛЬНО) ────────────────────────
  // У продакшені STORAGE_DRIVER=s3, і фото роздає Cloudflare R2 напряму —
  // наш сервер їх навіть не бачить. Це не тільки дешевше, а й правильніше:
  // віддача статики — не робота Node-процесу, який має обробляти запити.
  if ((process.env.STORAGE_DRIVER ?? 'local') === 'local') {
    const uploadDir = join(process.cwd(), process.env.UPLOAD_DIR ?? './uploads');
    mkdirSync(uploadDir, { recursive: true });
    app.useStaticAssets(uploadDir, {
      prefix: '/uploads/',
      maxAge: '7d', // фото не змінюються — хай браузер кешує
    });
  }

  // ── 6.5. ДОВІРА ДО ЗВОРОТНОГО ПРОКСІ ──────────────────────────────────────
  // ⚠️ Без цього рядка на будь-якому хостингу (Render, Fly, nginx, Vercel)
  // усі запити виглядають так, ніби прийшли з ОДНІЄЇ адреси — адреси
  // балансувальника. Наслідки:
  //   • rate limiting рахує спільний ліміт на всіх користувачів одразу;
  //   • у логах немає реального IP;
  //   • req.protocol завжди 'http', і Secure-куки можуть поводитись дивно.
  // trust proxy каже Express брати IP і протокол із заголовка X-Forwarded-For.
  //
  // ⚠️ І одразу про межу: довіряти цьому заголовку можна ТІЛЬКИ тоді, коли
  // перед тобою справді стоїть проксі, який його перезаписує. Якщо додаток
  // дивиться в інтернет напряму, будь-хто підробить X-Forwarded-For і обійде
  // будь-який ліміт за IP.
  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  // ── 7. ЄДИНИЙ ОБРОБНИК ПОМИЛОК ────────────────────────────────────────────
  // Не try/catch у кожному контролері, а один фільтр, який мапить будь-яку
  // помилку в коректний HTTP-код і структуроване тіло.
  app.useGlobalFilters(new AllExceptionsFilter());

  // ── 8. GRACEFUL SHUTDOWN ──────────────────────────────────────────────────
  // Kubernetes/докер/nodemon шлють SIGTERM. Без цих хуків процес помирає
  // миттєво, обриваючи запити на льоту й лишаючи відкриті конекшни до БД.
  // enableShutdownHooks вмикає onModuleDestroy/beforeApplicationShutdown
  // у всіх сервісах — див. PrismaService.
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);

  logger.log(`🏠 API піднято на http://localhost:${port}`);
  logger.log(`📁 Фото роздаються з http://localhost:${port}/uploads/`);
  logger.log(`❤️  Health: http://localhost:${port}/health/ready`);
}

bootstrap().catch((error) => {
  // Помилка старту — це не те, що варто тихо ковтати.
  // Процес має впасти голосно, щоб оркестратор його перезапустив.
  // eslint-disable-next-line no-console
  console.error('Не вдалося підняти застосунок:', error);
  process.exit(1);
});
