import { Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthThrottle, Public } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { PHOTO_CONTENT_TYPES } from '../listings/listing-photos.js';
import { PhotoSearchService } from './photo-search.service.js';
import { readBody } from './read-body.js';

/** Site fotoğrafı göndermeden küçültür (uzun kenar 640 piksel): gerçek istek 200 KB'ı geçmez. */
export const PHOTO_SEARCH_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Fotoğrafla arama (rakip 3c, ADR-0124): gövde fotoğrafın kendisidir. Dönen kimlik aramada
 * `similarTo` olarak kullanılır. Hesap pahalıdır: giriş uçlarının sıkı hız sınırı geçerlidir.
 */
@Public()
@AuthThrottle()
@Controller('v1/search/photo')
export class PhotoSearchController {
  constructor(private readonly photos: PhotoSearchService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async create(@Ctx() ctx: RequestContext, @Req() request: Request) {
    const type = request.headers['content-type']?.split(';')[0]?.trim() ?? '';
    if (!(PHOTO_CONTENT_TYPES as readonly string[]).includes(type)) {
      throw new AppException('listing.errors.photoTypeInvalid', HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }
    // Boyutu baştan belli olan büyük gövde okunmadan geri çevrilir (yanıt gönderene ulaşır).
    const tooLarge = Number(request.headers['content-length'] ?? 0) > PHOTO_SEARCH_MAX_BYTES;
    const image = tooLarge ? null : await readBody(request, PHOTO_SEARCH_MAX_BYTES);
    if (!image) {
      throw new AppException('listing.errors.photoTooLarge', HttpStatus.PAYLOAD_TOO_LARGE, {
        values: { max: PHOTO_SEARCH_MAX_BYTES / (1024 * 1024) },
      });
    }
    return this.photos.create(ctx.market, image);
  }
}
