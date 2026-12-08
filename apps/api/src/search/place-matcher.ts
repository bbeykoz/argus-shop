import { foldForComparison } from '@argus/i18n';

export interface MatchablePlace {
  readonly id: string;
  readonly parentId: string | null;
  readonly level: number;
  readonly name: string;
  readonly nameLatin: string;
}

export interface PlaceMatch {
  readonly placeId: string;
  /** Sorgudan çıkarılan kelimeler dışında kalan metin (boş olabilir). */
  readonly rest: string;
}

/** Kelime grubu en fazla bu kadar kelime (ör. "Velika Tarnovo" iki, "Stara Zagora" iki). */
const MAX_WORDS = 3;

/**
 * Sorgudaki yer adlarını yer süzgecine çevirir ("İstanbul Kadıköy 2+1 kiralık" → Kadıköy).
 * Yanlış süzgeç sonuç kaybettirdiği için temkinlidir:
 *
 * - En üst düzey birim (il, област) tek başına süzgeç olur; aynı adı taşıyan başka ildeki bir
 *   birim varsa olmaz.
 * - Alt birim (ilçe, община, yerleşim) yalnızca üstüyle birlikte yazılırsa süzgeç olur. Tek
 *   başına yazılan ilçe adı (ör. "Pazar", "Merkez") metin olarak aranır.
 * - Birbiriyle ilişkisiz iki yer yazılırsa süzgeç uygulanmaz.
 *
 * Karşılaştırma katlanmış biçimde yapılır: "kadikoy" = "Kadıköy", "sofia" = "София".
 */
export class PlaceMatcher {
  private readonly byName = new Map<string, MatchablePlace[]>();
  private readonly byId = new Map<string, MatchablePlace>();

  constructor(places: Iterable<MatchablePlace>) {
    for (const place of places) {
      this.byId.set(place.id, place);
      for (const name of new Set([fold(place.name), fold(place.nameLatin)])) {
        if (!name) continue;
        const list = this.byName.get(name) ?? [];
        list.push(place);
        this.byName.set(name, list);
      }
    }
  }

  match(query: string): PlaceMatch | null {
    const words = query.split(/\s+/).filter(Boolean);
    const folded = words.map(fold);
    const found: { start: number; end: number; places: MatchablePlace[] }[] = [];
    for (let start = 0; start < words.length;) {
      let hit: (typeof found)[number] | undefined;
      for (let size = Math.min(MAX_WORDS, words.length - start); size > 0 && !hit; size--) {
        const places = this.byName.get(folded.slice(start, start + size).join(' '));
        if (places) hit = { start, end: start + size, places };
      }
      if (hit) {
        found.push(hit);
        start = hit.end;
      } else {
        start += 1;
      }
    }
    if (found.length === 0) return null;

    // Her kelime grubu için: üstü başka bir grupta yazılmış alt birim veya en üst düzey birim.
    const resolved = found.map((f) => {
      const mentioned = new Set(
        found.filter((other) => other !== f).flatMap((other) => other.places.map((p) => p.id)),
      );
      const anchored = f.places.filter(
        (p) => p.parentId !== null && this.ancestors(p).some((a) => mentioned.has(a)),
      );
      if (anchored.length === 1) return anchored[0]!;
      if (anchored.length > 1) return null;
      // Tek başına yazılan ad: tek bir en üst birim ve aynı adlı diğerleri onun içindeyse
      // ("Varna" ili ve Varna şehri). "Sofia" hem il hem başka ildeki başkent: süzgeç yok.
      const top = f.places.filter((p) => p.parentId === null);
      if (top.length !== 1) return null;
      const root = top[0]!;
      const inside = f.places.every((p) => p === root || this.ancestors(p).includes(root.id));
      return inside ? root : null;
    });
    if (resolved.some((p) => p === null)) return null;
    const chosen = resolved as MatchablePlace[];
    // En derin birim seçilir; diğerleri onun üstü olmalı.
    const deepest = chosen.reduce((a, b) => (b.level > a.level ? b : a));
    const chain = new Set([deepest.id, ...this.ancestors(deepest)]);
    if (!chosen.every((p) => chain.has(p.id))) return null;

    const used = new Set(found.flatMap((f) => range(f.start, f.end)));
    return { placeId: deepest.id, rest: words.filter((_, i) => !used.has(i)).join(' ') };
  }

  private ancestors(place: MatchablePlace): string[] {
    const result: string[] = [];
    for (let p = place.parentId ? this.byId.get(place.parentId) : undefined; p;) {
      result.push(p.id);
      p = p.parentId ? this.byId.get(p.parentId) : undefined;
    }
    return result;
  }
}

function fold(text: string): string {
  return foldForComparison(text).toLowerCase();
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start }, (_, i) => start + i);
}
