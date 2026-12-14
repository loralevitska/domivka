import { BadRequestException } from '@nestjs/common';
import type { Cursor } from './types';

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as Cursor).id !== 'string' ||
      typeof (parsed as Cursor).createdAt !== 'string' ||
      Number.isNaN(Date.parse((parsed as Cursor).createdAt))
    ) {
      throw new Error('bad shape');
    }

    return parsed as Cursor;
  } catch {
    throw new BadRequestException({ error: 'BAD_CURSOR', message: 'Некоректний курсор' });
  }
}
