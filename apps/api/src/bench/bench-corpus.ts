import { LOCALES, type Locale, type Market } from '@argus/types';
import { mergeAttributes, optionsOwnerId, type AttributeDef } from '../catalog/attribute-schema.js';
import type { AttributeType } from '../catalog/attribute-schema.js';
import { loadTranslations, type TranslationMap } from '../catalog/translations.js';
import type { Database } from '../infra/database-router.js';
import type { PlaceRow } from '../places/places.service.js';

/** Sentetik ilan üretimi için katalog ve adres verisi (veritabanından yalnızca okunur). */
export interface BenchOption {
  readonly id: string;
  readonly value: string;
  readonly parentId: string | null;
  readonly labels: readonly string[];
}

export interface BenchAttribute {
  readonly id: string;
  readonly key: string;
  readonly type: AttributeType;
  readonly min: number | null;
  readonly max: number | null;
  readonly dependsOn: string | null;
  readonly options: readonly BenchOption[];
}

export interface BenchCategory {
  readonly id: string;
  readonly key: string;
  readonly chain: readonly string[];
  readonly listingType: string;
  /** Yoldaki kategorilerin üç dildeki adları. */
  readonly names: readonly string[];
  /** Kategorinin kendi adları (ilan başlığı için). */
  readonly ownNames: readonly string[];
  readonly attributes: readonly BenchAttribute[];
}

export interface BenchPlace {
  readonly id: string;
  readonly path: readonly string[];
  readonly names: readonly string[];
  readonly location: { readonly lat: number; readonly lng: number } | null;
}

export interface BenchCorpus {
  readonly categories: readonly BenchCategory[];
  readonly places: readonly BenchPlace[];
}

const allNames = (map: TranslationMap, id: string): string[] =>
  Object.values(map.get(id)?.get('name') ?? {}).filter((v): v is string => Boolean(v));

/** Adres birimleri: en alt düzeydeki her birim, kökten zinciriyle. */
export function benchPlaces(rows: readonly PlaceRow[]): BenchPlace[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const parents = new Set(rows.map((row) => row.parentId).filter(Boolean));
  return rows
    .filter((row) => !parents.has(row.id))
    .map((leaf) => {
      const lineage: PlaceRow[] = [];
      for (
        let row: PlaceRow | undefined = leaf;
        row;
        row = row.parentId ? byId.get(row.parentId) : undefined
      ) {
        lineage.unshift(row);
      }
      const located = lineage.toReversed().find((p) => p.lat !== null && p.lng !== null);
      return {
        id: leaf.id,
        path: lineage.map((p) => p.id),
        names: lineage.flatMap((p) => [p.name, p.nameLatin]),
        location: located ? { lat: located.lat!, lng: located.lng! } : null,
      };
    });
}

/** Marketin görünür yaprak kategorileri, alan şemaları ve seçenek etiketleri. */
export async function loadBenchCategories(
  db: Database,
  locales: readonly Locale[] = LOCALES,
): Promise<BenchCategory[]> {
  const rows = await db.category.findMany({
    where: { archivedAt: null, enabled: true },
    select: { id: true, key: true, parentId: true, path: true, listingType: true },
  });
  const visible = new Set<string>();
  for (const row of [...rows].sort((a, b) => a.path.length - b.path.length)) {
    if (row.parentId === null || visible.has(row.parentId)) visible.add(row.id);
  }
  const shown = rows.filter((row) => visible.has(row.id));
  const parents = new Set(shown.map((row) => row.parentId));
  const leaves = shown.filter((row) => !parents.has(row.id));
  const ids = shown.map((row) => row.id);
  const [names, definitions] = await Promise.all([
    loadTranslations(db, 'CATEGORY', ids, locales),
    db.attributeDefinition.findMany({
      where: { categoryId: { in: ids }, archivedAt: null },
    }) as Promise<AttributeDef[]>,
  ]);
  const options = await db.attributeOption.findMany({
    where: { attributeId: { in: definitions.map((d) => d.id) }, archivedAt: null },
    select: { id: true, attributeId: true, value: true, parentOptionId: true },
    // Çok aranan oyunlar listenin başındadır (`createGenerator` ağırlığı buna bakar).
    orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
  });
  const optionNames = await loadTranslations(
    db,
    'OPTION',
    options.map((o) => o.id),
    locales,
  );
  return leaves.map((leaf) => {
    const chain = leaf.path.split('/').filter(Boolean);
    const schema = mergeAttributes(
      chain.map((id) => definitions.filter((d) => d.categoryId === id)),
    );
    return {
      id: leaf.id,
      key: leaf.key,
      chain,
      listingType: leaf.listingType,
      names: chain.flatMap((id) => allNames(names, id)),
      ownNames: allNames(names, leaf.id),
      attributes: schema.map((def) => ({
        id: def.id,
        key: def.key,
        type: def.type,
        min: def.minValue,
        max: def.maxValue,
        dependsOn: def.dependsOn,
        options: options
          .filter((o) => o.attributeId === optionsOwnerId(def))
          .map((o) => ({
            id: o.id,
            value: o.value,
            parentId: o.parentOptionId,
            labels: allNames(optionNames, o.id),
          })),
      })),
    };
  });
}

export async function loadBenchCorpus(
  db: Database,
  places: { list(market: Market): Promise<PlaceRow[]> },
  market: Market,
  /** Adların dilleri; örnek ilanlar tek dilde yazılır (ADR-0109). */
  locales: readonly Locale[] = LOCALES,
): Promise<BenchCorpus> {
  const [categories, rows] = await Promise.all([
    loadBenchCategories(db, locales),
    places.list(market),
  ]);
  return { categories, places: benchPlaces(rows) };
}
