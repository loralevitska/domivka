import { ConflictException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly prisma: PrismaService) {}

  async run<T>(params: {
    userId: string;
    key: string | undefined;
    endpoint: string;
    payload: unknown;
    handler: () => Promise<T>;
  }): Promise<T> {
    const { userId, key, endpoint, payload, handler } = params;

    if (!key) return handler();

    const requestHash = createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');

    // responseStatus 0 marks the key as in progress.
    try {
      await this.prisma.idempotencyKey.create({
        data: {
          userId,
          key,
          endpoint,
          requestHash,
          responseStatus: 0,
          responseBody: {},
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.handleDuplicate<T>(userId, key, requestHash);
      }
      throw error;
    }

    try {
      const result = await handler();

      await this.prisma.idempotencyKey.update({
        where: { userId_key: { userId, key } },
        data: {
          responseStatus: 200,
          responseBody: result as Prisma.InputJsonValue,
        },
      });

      return result;
    } catch (error) {
      await this.prisma.idempotencyKey
        .delete({ where: { userId_key: { userId, key } } })
        .catch(() => undefined);
      throw error;
    }
  }

  private async handleDuplicate<T>(userId: string, key: string, requestHash: string): Promise<T> {
    const existing = await this.prisma.idempotencyKey.findUnique({
      where: { userId_key: { userId, key } },
    });

    if (!existing) {
      throw new ConflictException({
        error: 'IDEMPOTENCY_RACE',
        message: 'Запит обробляється, спробуйте ще раз',
      });
    }

    if (existing.requestHash !== requestHash) {
      throw new UnprocessableEntityException({
        error: 'IDEMPOTENCY_KEY_REUSED',
        message: 'Цей Idempotency-Key уже використано з іншими даними',
      });
    }

    if (existing.responseStatus === 0) {
      throw new ConflictException({
        error: 'IDEMPOTENCY_IN_PROGRESS',
        message: 'Такий самий запит зараз обробляється',
      });
    }

    this.logger.log(`Ідемпотентний повтор ${key} — віддаю збережену відповідь`);
    return existing.responseBody as T;
  }

  async cleanup(olderThanHours = 24): Promise<number> {
    const threshold = new Date(Date.now() - olderThanHours * 60 * 60 * 1000);
    const result = await this.prisma.idempotencyKey.deleteMany({
      where: { createdAt: { lt: threshold } },
    });
    return result.count;
  }
}
