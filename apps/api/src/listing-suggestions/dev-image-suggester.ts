import type { Locale, Market } from '@argus/types';
import type { DatabaseRouter } from '../infra/database-router.js';
import { ImageSuggester, type ImageSuggestion } from './image-suggester.js';

/**
 * Geliştirme önericisi: fotoğrafa bakmaz; markette en çok yayında ilanı olan kategorileri
 * önerir, başlık önermez. Arayüz geliştirmede gerçekçi bir liste verir.
 */
export class DevImageSuggester extends ImageSuggester {
  constructor(private readonly databases: DatabaseRouter) {
    super();
  }

  async suggest(market: Market, _locale: Locale, _image: unknown, limit: number) {
    const rows = await this.databases.db(market).listing.groupBy({
      by: ['categoryId'],
      where: { status: 'ACTIVE' },
      _count: { categoryId: true },
      orderBy: { _count: { categoryId: 'desc' } },
      // Servis yaprak olmayanları eler; fazlasını iste.
      take: limit * 4,
    });
    return {
      categoryIds: rows.map((row) => row.categoryId),
      title: null,
    } satisfies ImageSuggestion;
  }
}
