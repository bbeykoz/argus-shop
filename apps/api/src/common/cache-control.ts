import {
  Injectable,
  SetMetadata,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { HEADERS_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { tap, type Observable } from 'rxjs';
import { LOCALE_HEADER, MARKET_HEADER } from '../context/request-context.js';

/**
 * Herkese açık okuma uçlarının önbellek süreleri (saniye; ADR-0077). Yanıt kişiye özel değildir:
 * yalnızca market, dil ve yol parametrelerine bağlıdır. `stale` süresince eski yanıt hemen
 * verilir, arkada tazelenir.
 */
export const CACHE_PROFILES = {
  /**
   * Kategori ağacı, şema ve seçenekler. API ağacı 60 sn bellekte tutar ve panel değişikliğinde
   * hemen yeniler; istemci de en çok bu kadar eski kopya görür.
   */
  catalog: { maxAge: 60, stale: 300 },
  /** İl, ilçe, mahalle (neredeyse hiç değişmez). */
  places: { maxAge: 3600, stale: 86_400 },
  /** İlan ayrıntısı, satıcı profili, mağaza, yorumlar. */
  listing: { maxAge: 60, stale: 300 },
  /** Arama, vitrin, öneri: yeni ilanlar kısa sürede görünsün. */
  search: { maxAge: 30, stale: 120 },
  /** Yasal metinler (yayımlanan sürüm değişmez; yeni sürüm en geç 5 dk'da görünür). */
  legal: { maxAge: 300, stale: 3600 },
  /** Panelden değişen market ayarları (web de 60 sn'de bir yeniden okur). */
  settings: { maxAge: 60, stale: 300 },
  /** Site haritası kaynağı. */
  sitemap: { maxAge: 3600, stale: 3600 },
} as const;

export type CacheProfile = keyof typeof CACHE_PROFILES;

export const CACHE_PROFILE_KEY = 'argus:cacheProfile';

/** Uç herkese açık önbelleğe alınabilir (yalnızca başarılı GET yanıtı). */
export const CachePublic = (profile: CacheProfile) => SetMetadata(CACHE_PROFILE_KEY, profile);

/** Yanıtın bağlı olduğu istek başlıkları: market ve dil (ADR-0004). */
export const CACHE_VARY = [MARKET_HEADER, LOCALE_HEADER, 'accept-language'].join(', ');

export const NO_STORE = 'no-store';

export function publicCacheHeader(profile: CacheProfile): string {
  const { maxAge, stale } = CACHE_PROFILES[profile];
  return `public, max-age=${maxAge}, stale-while-revalidate=${stale}`;
}

/**
 * Varsayılan `no-store` (ADR-0077): oturumlu yanıtlar, hatalar (koruyucuların 401/429'u dahil)
 * ve işaretlenmemiş uçlar hiçbir önbellekte tutulmaz. Her isteğin başında yazılır.
 */
export function noStoreByDefault(_req: unknown, res: Response, next: () => void): void {
  res.setHeader('Cache-Control', NO_STORE);
  next();
}

/**
 * `@CachePublic` ile işaretlenen GET ucu başarılı yanıtta `public` ve `Vary` alır (ADR-0077).
 * Uç kendi başlığını yazarsa (`@Header`, `@Res`) o geçer.
 */
@Injectable()
export class CacheControlInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const response = http.getResponse<Response>();
    const method = http.getRequest<{ method: string }>().method;
    const profile = this.reflector.getAllAndOverride<CacheProfile | undefined>(CACHE_PROFILE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!profile || (method !== 'GET' && method !== 'HEAD')) return next.handle();
    const own = this.reflector.get<{ name: string }[] | undefined>(
      HEADERS_METADATA,
      context.getHandler(),
    );
    if (own?.some((h) => h.name.toLowerCase() === 'cache-control')) return next.handle();
    return next.handle().pipe(
      tap(() => {
        if (response.headersSent) return;
        response.setHeader('Cache-Control', publicCacheHeader(profile));
        response.setHeader('Vary', CACHE_VARY);
      }),
    );
  }
}
