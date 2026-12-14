import { BadRequestException, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { ZodError, type ZodType, type ZodTypeDef } from 'zod';

export class ZodValidationPipe<TOut> implements PipeTransform<unknown, TOut> {
  constructor(private readonly schema: ZodType<TOut, ZodTypeDef, unknown>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): TOut {
    try {
      return this.schema.parse(value);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException({
          error: 'VALIDATION_FAILED',
          message: 'Дані не пройшли перевірку',
          details: error.errors.map((issue) => ({
            path: issue.path.join('.'),
            code: issue.code,
            message: issue.message,
          })),
        });
      }
      throw error;
    }
  }
}

export const zodBody = <TOut>(schema: ZodType<TOut, ZodTypeDef, unknown>): ZodValidationPipe<TOut> =>
  new ZodValidationPipe(schema);
