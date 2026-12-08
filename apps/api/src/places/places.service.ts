import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { stableId } from '../catalog/seed/stable-id.js';
import { CsvError, parseCsv } from '../catalog/csv.js';
import { DatabaseRouter } from '../infra/database-router.js';

/** Paketle gelen veri: `prisma/data/places-<market>.csv` (src ve dist'ten aynı göreli yol). */
export const PLACES_DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../prisma/data');
const HEADER = 'code,parent,level,name,nameLatin,lat,lng';

export interface PlaceRow {
  readonly id: string;
  readonly code: string;
  readonly parentId: string | null;
  readonly level: number;
  readonly name: string;
  readonly nameLatin: string;
  readonly lat: number | null;
  readonly lng: number | null;
}

export interface PlaceView {
  readonly id: string;
  readonly code: string;
  readonly level: number;
  readonly name: string;
  /** Birimin merkezi (haritada yaklaşık konum); bilinmiyorsa boş. */
  readonly lat: number | null;
  readonly lng: number | null;
}

export const placeId = (market: Market, code: string) => stableId(`place:${market}:${code}`);

const notFound = () => new AppException('listing.errors.placeNotFound', HttpStatus.NOT_FOUND);

/**
 * İdari birimler (ADR-0012). Veri değişmediği için market başına bir kez belleğe alınır.
 * Bulgarca arayüzde yerel (Kiril) ad, diğer dillerde Latin yazım gösterilir.
 */
@Injectable()
export class PlacesService {
  private readonly cache = new Map<Market, Promise<Map<string, PlaceRow>>>();

  constructor(private readonly databases: DatabaseRouter) {}

  private all(market: Market): Promise<Map<string, PlaceRow>> {
    let rows = this.cache.get(market);
    if (!rows) {
      rows = this.databases
        .db(market)
        .place.findMany()
        .then((list) => new Map(list.map((p) => [p.id, p])));
      // Hata önbellekte kalmasın.
      rows.catch(() => this.cache.delete(market));
      this.cache.set(market, rows);
    }
    return rows;
  }

  private view(row: PlaceRow, locale: Locale): PlaceView {
    return {
      id: row.id,
      code: row.code,
      level: row.level,
      name: locale === 'bg' ? row.name : row.nameLatin,
      lat: row.lat,
      lng: row.lng,
    };
  }

  /** Bir birimin alt birimleri (üst verilmezse en üst düzey), ada göre sıralı. */
  async children(market: Market, locale: Locale, parentId?: string): Promise<PlaceView[]> {
    const rows = await this.all(market);
    if (parentId !== undefined && !rows.has(parentId)) throw notFound();
    const collator = new Intl.Collator(locale);
    return [...rows.values()]
      .filter((r) => r.parentId === (parentId ?? null))
      .map((r) => this.view(r, locale))
      .sort((a, b) => collator.compare(a.name, b.name));
  }

  /** Birim ve üstleri (kökten yaprağa). */
  async chain(market: Market, locale: Locale, id: string): Promise<PlaceView[]> {
    const rows = await this.all(market);
    const result: PlaceView[] = [];
    for (let row = rows.get(id); row; row = row.parentId ? rows.get(row.parentId) : undefined) {
      result.unshift(this.view(row, locale));
    }
    if (result.length === 0) throw notFound();
    return result;
  }

  /** Birim ve bütün alt birimleri (il seçilince ilçelerdeki ilanlar da listelenir); yoksa null. */
  async descendants(market: Market, id: string): Promise<string[] | null> {
    const rows = await this.all(market);
    if (!rows.has(id)) return null;
    const ids = [id];
    for (let index = 0; index < ids.length; index++) {
      for (const row of rows.values()) if (row.parentId === ids[index]) ids.push(row.id);
    }
    return ids;
  }

  /** Kart için kısa yer adı: en alttaki iki birim, alttan üste (ör. Kadıköy, İstanbul). */
  async shortName(market: Market, locale: Locale, id: string): Promise<string[]> {
    const rows = await this.all(market);
    const names: string[] = [];
    for (
      let row = rows.get(id);
      row && names.length < 2;
      row = row.parentId ? rows.get(row.parentId) : undefined
    ) {
      names.push(this.view(row, locale).name);
    }
    return names;
  }

  /** Bütün birimler, ham kayıtlar (aramada yer adı eşleştirme). */
  async list(market: Market): Promise<PlaceRow[]> {
    return [...(await this.all(market)).values()];
  }

  /** Birim ve üstleri, kökten yaprağa ham kayıtlar (arama dizini: kimlikler, iki yazım, merkez). */
  async lineage(market: Market, id: string): Promise<PlaceRow[]> {
    const rows = await this.all(market);
    const result: PlaceRow[] = [];
    for (let row = rows.get(id); row; row = row.parentId ? rows.get(row.parentId) : undefined) {
      result.unshift(row);
    }
    return result;
  }

  /** İlanın yaklaşık konumu: birimin, yoksa üst birimin merkezi. */
  async find(market: Market, id: string): Promise<PlaceRow | undefined> {
    return (await this.all(market)).get(id);
  }

  async coordinates(market: Market, id: string): Promise<{ lat: number; lng: number } | null> {
    const rows = await this.all(market);
    for (let row = rows.get(id); row; row = row.parentId ? rows.get(row.parentId) : undefined) {
      if (row.lat !== null && row.lng !== null) return { lat: row.lat, lng: row.lng };
    }
    return null;
  }

  /**
   * Paketle gelen CSV'yi yükler; yalnızca eksik birimleri ekler. Üst birim satırı alt
   * birimlerden önce gelmelidir (dosya böyle üretilir).
   */
  async import(market: Market, file = join(PLACES_DATA_DIR, `places-${market.toLowerCase()}.csv`)) {
    const rows = parseCsv(await readFile(file, 'utf8'));
    if (rows[0]?.join(',') !== HEADER) throw new CsvError(1);
    const data = rows.slice(1).map((cells, index) => {
      const [code, parent, level, name, nameLatin, lat, lng] = cells;
      if (cells.length !== 7 || !code || !name || !nameLatin || !/^[1-3]$/.test(level ?? '')) {
        throw new CsvError(index + 2);
      }
      return {
        id: placeId(market, code),
        code,
        parentId: parent ? placeId(market, parent) : null,
        level: Number(level),
        name,
        nameLatin,
        lat: lat ? Number(lat) : null,
        lng: lng ? Number(lng) : null,
      };
    });
    const db = this.databases.db(market);
    let created = 0;
    // Üstler önce: düzey sırasıyla, büyük parçalar halinde.
    for (const level of [1, 2, 3]) {
      const batch = data.filter((d) => d.level === level);
      for (let i = 0; i < batch.length; i += 1000) {
        const result = await db.place.createMany({
          data: batch.slice(i, i + 1000),
          skipDuplicates: true,
        });
        created += result.count;
      }
    }
    this.cache.delete(market);
    return { total: data.length, created };
  }
}
