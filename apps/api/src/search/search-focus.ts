import type { CategoryNode } from '../catalog/catalog.service.js';

/** Sonuçların en az bu kadarı aynı kategorideyse arama o kategoriyi hedefliyor sayılır. */
export const FOCUS_SHARE = 0.6;

type Node = Pick<CategoryNode, 'id' | 'name'> & { readonly children: readonly Node[] };

/**
 * Kategorisiz metin aramasında ("telefon") sonuçların toplandığı en alt kategori; süzgeçleri
 * (marka, dahili hafıza) arama sayfasında gösterilir. Sonuçlar dağınıksa null.
 */
export function focusCategory(
  roots: readonly Node[],
  counts: ReadonlyMap<string, number>,
  total: number,
): { readonly id: string; readonly name: string } | null {
  let found: Node | undefined;
  for (let nodes = roots; nodes.length > 0; nodes = found.children) {
    const next = nodes.find((node) => (counts.get(node.id) ?? 0) >= total * FOCUS_SHARE);
    if (!next || total === 0) break;
    found = next;
  }
  return found ? { id: found.id, name: found.name } : null;
}
