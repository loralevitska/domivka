import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const { status, body } = this.toHttpResponse(exception);

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} → ${status} [${request.requestId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    } else {
      this.logger.warn(`${request.method} ${request.url} → ${status} [${request.requestId}]`);
    }

    response.status(status).json({
      ...body,
      requestId: request.requestId,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }

  private toHttpResponse(exception: unknown): {
    status: number;
    body: Record<string, unknown>;
  } {
    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      return {
        status: exception.getStatus(),
        body: typeof payload === 'string' ? { message: payload } : (payload as Record<string, unknown>),
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.fromPrisma(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        body: { error: 'INTERNAL', message: 'Внутрішня помилка запиту до бази' },
      };
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        body: { error: 'DB_UNAVAILABLE', message: 'База даних тимчасово недоступна' },
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { error: 'INTERNAL', message: 'Внутрішня помилка сервера' },
    };
  }

  private fromPrisma(error: Prisma.PrismaClientKnownRequestError): {
    status: number;
    body: Record<string, unknown>;
  } {
    switch (error.code) {
      case 'P2002': {
        const target = (error.meta?.['target'] as string[] | undefined)?.join(', ');
        return {
          status: HttpStatus.CONFLICT,
          body: {
            error: 'ALREADY_EXISTS',
            message: 'Такий запис уже існує',
            field: target ?? null,
          },
        };
      }

      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          body: { error: 'NOT_FOUND', message: 'Запис не знайдено' },
        };

      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          body: {
            error: 'FOREIGN_KEY_VIOLATION',
            message: 'Посилання на неіснуючий або зайнятий запис',
          },
        };

      case 'P2000':
        return {
          status: HttpStatus.UNPROCESSABLE_ENTITY,
          body: { error: 'VALUE_TOO_LONG', message: 'Значення задовге для цього поля' },
        };

      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          body: { error: 'DB_ERROR', message: 'Помилка бази даних', code: error.code },
        };
    }
  }
}
