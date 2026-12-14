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

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
  });

  app.use(helmet({ crossOriginResourcePolicy: false }));

  app.use(json({ limit: '256kb' }));
  app.use(urlencoded({ extended: true, limit: '256kb' }));

  app.use(cookieParser());

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId = incoming && incoming.length <= 64 ? incoming : randomUUID();
    (req as Request & { requestId?: string }).requestId = requestId;
    res.setHeader('x-request-id', requestId);
    next();
  });

  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'],
    credentials: true,
  });

  if ((process.env.STORAGE_DRIVER ?? 'local') === 'local') {
    const uploadDir = join(process.cwd(), process.env.UPLOAD_DIR ?? './uploads');
    mkdirSync(uploadDir, { recursive: true });
    app.useStaticAssets(uploadDir, {
      prefix: '/uploads/',
      maxAge: '7d',
    });
  }

  if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  app.useGlobalFilters(new AllExceptionsFilter());

  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);

  logger.log(`🏠 API піднято на http://localhost:${port}`);
  logger.log(`📁 Фото роздаються з http://localhost:${port}/uploads/`);
  logger.log(`❤️  Health: http://localhost:${port}/health/ready`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Не вдалося підняти застосунок:', error);
  process.exit(1);
});
