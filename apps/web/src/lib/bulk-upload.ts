import {
  isDepositCategory,
  type MarketConfig,
  type ParcelSize,
  type ShippingPayer,
} from '@argus/config';
import type { ListingStatus } from '@argus/types';
import type { CategoryTreeNode } from './category-search';
import type { MoneyView } from './listing-api';

/** Excel ile toplu yüklemenin API yanıtları ve fotoğraf eşleştirmesi (ADR-0139). */

/** API'nin dosya sınırı (`BULK_MAX_BYTES`). */
export const BULK_FILE_MAX_BYTES = 2 * 1024 * 1024;

export type BulkIssueCode =
  'required' | 'invalid' | 'tooShort' | 'tooLong' | 'tooBig' | 'duplicate';

export interface BulkUploadProduct {
  readonly code: string;
  readonly line: number;
  readonly title: string;
  readonly price: MoneyView | null;
  readonly stock: number | null;
  /** Beden ve renk sayısı; seçeneksiz üründe 0. */
  readonly variants: number;
  readonly issues: readonly {
    readonly line: number;
    readonly column: string;
    readonly code: BulkIssueCode;
  }[];
  readonly listingId: string | null;
  readonly status: ListingStatus | null;
}

export interface BulkUploadResult {
  /** Okunmayan sütunların başlıkları. */
  readonly ignored: readonly string[];
  readonly missing: readonly string[];
  readonly created: number;
  readonly maxDrafts: number;
  readonly products: readonly BulkUploadProduct[];
}

export interface BulkUploadTarget {
  readonly categoryId: string;
  readonly placeId: string;
  readonly parcelSize: ParcelSize;
  readonly shippingPayer: ShippingPayer;
}

/** Hatasız ve henüz ilanı olmayan ürünler: "taslak yap" düğmesi bunları oluşturur. */
export const creatable = ({ products }: BulkUploadResult): BulkUploadProduct[] =>
  products.filter((product) => product.issues.length === 0 && product.listingId === null);

export const faulty = ({ products }: BulkUploadResult): BulkUploadProduct[] =>
  products.filter((product) => product.issues.length > 0);

/** Fotoğraf bekleyen taslaklar. */
export const draftsOf = ({ products }: BulkUploadResult): BulkUploadProduct[] =>
  products.filter((product) => product.listingId !== null && product.status === 'DRAFT');

/** Yalnızca kargoyla satılan ürünlerin kategorileri (araç, emlak, hizmet ve dijital ürün değil). */
export function bulkCategories<T extends CategoryTreeNode & { readonly children: readonly T[] }>(
  tree: readonly T[],
  deposit: MarketConfig['deposit'],
): T[] {
  const walk = (nodes: readonly T[], keys: readonly string[]): T[] =>
    nodes.flatMap((node) => {
      const path = [...keys, node.key];
      if (isDepositCategory(deposit, path)) return [];
      if (node.children.length === 0) return node.listingType === 'PHYSICAL' ? [node] : [];
      const children = walk(node.children, path);
      return children.length > 0 ? [{ ...node, children }] : [];
    });
  return walk(tree, []);
}

const EXTENSION = /\.[A-Za-z0-9]{2,5}$/;
/** Koddan sonraki sıra: `KOD-1`, `KOD_2`, `KOD 3`, `KOD (4)`. */
const ORDER = /[\s_-]*(?:\((\d{1,2})\)|(?<=[\s_-])(\d{1,2}))$/;

/**
 * Fotoğraf adındaki ürün kodu ve sıra. Kodun kendisi rakamla bitebilir (`TS-10.jpg`): önce adın
 * tamamı, sonra sırası atılmış hâli aranır. macOS adları ayrık harfle yazar; NFC'ye çevrilir.
 */
export function photoCode(
  fileName: string,
  codes: ReadonlySet<string>,
): { readonly code: string; readonly order: number } | null {
  const name = fileName
    .normalize('NFC')
    .replace(EXTENSION, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (codes.has(name)) return { code: name, order: 0 };
  const match = ORDER.exec(name);
  if (!match) return null;
  const code = name.slice(0, match.index);
  return codes.has(code) ? { code, order: Number(match[1] ?? match[2]) } : null;
}

export interface PhotoMatches<T> {
  /** Ürün ürün, fotoğrafın sırasıyla (ilki vitrin fotoğrafı). */
  readonly matched: readonly { readonly code: string; readonly files: readonly T[] }[];
  readonly unmatched: readonly string[];
  /** Ürün başına sınırı aşan fotoğraflar. */
  readonly extra: readonly string[];
}

export function matchPhotos<T extends { readonly name: string }>(
  files: readonly T[],
  codes: readonly string[],
  /** Üründe bu oturumda yüklenen fotoğraf sayısı. */
  loaded: ReadonlyMap<string, number>,
  max: number,
): PhotoMatches<T> {
  const known = new Set(codes);
  const groups = new Map<string, { file: T; order: number }[]>();
  const unmatched: string[] = [];
  for (const file of files) {
    const found = photoCode(file.name, known);
    if (!found) {
      unmatched.push(file.name);
      continue;
    }
    groups.set(found.code, [...(groups.get(found.code) ?? []), { file, order: found.order }]);
  }
  const matched: { code: string; files: T[] }[] = [];
  const extra: string[] = [];
  for (const code of codes) {
    const photos = (groups.get(code) ?? []).sort((a, b) => a.order - b.order);
    const room = Math.max(0, max - (loaded.get(code) ?? 0));
    const accepted = photos.slice(0, room).map(({ file }) => file);
    if (accepted.length > 0) matched.push({ code, files: accepted });
    extra.push(...photos.slice(room).map(({ file }) => file.name));
  }
  return { matched, unmatched, extra };
}

/** Listeyi en çok `size` öğelik parçalara böler. */
export const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );
