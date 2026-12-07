import { HttpStatus, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { AppException } from './app.exception.js';

/**
 * İstek gövdesini zod şemasıyla doğrular. Hata yanıtı alan adını ve zod hata kodunu verir;
 * değerleri geri yansıtmaz. Bilinmeyen alanlar şemada `strict` ile reddedilir.
 */
export class ZodBodyPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
      fields: result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(body)',
        code: issue.message.startsWith('argus.') ? issue.message.slice(6) : issue.code,
      })),
    });
  }
}
