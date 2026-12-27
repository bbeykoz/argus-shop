import {
  resolveDepartments,
  worldById,
  worldOfCategoryKey,
  type DepartmentId,
} from '@argus/config';
import type { CategoryNode, ListingCard } from './listing-api';

/** Mağazalar araç çubuğunun menü modeli (giydirme d4): sunucuda kurulur, istemciye düz veri gider. */
export interface MenuLink {
  readonly id: string;
  readonly name: string;
  readonly href: string;
}

export interface MenuGroup {
  readonly id: string;
  readonly name: string;
  /** Başlığın kategorisi yoksa bağlantısı da yoktur. */
  readonly href: string | null;
  readonly options: readonly MenuLink[];
}

export interface MenuDepartment {
  readonly id: DepartmentId;
  readonly icon: string;
  readonly tint: string;
  /** Kart fotoğrafının kategorisi; `null`: bölümün tamamı. */
  readonly coverId: string | null;
  readonly name: string;
  readonly href: string;
  readonly groups: readonly MenuGroup[];
}

/** Panelde gösterilen yeni ürün (`/api/departments/[id]`). */
export interface FreshProduct {
  readonly id: string;
  readonly title: string;
  readonly href: string;
  readonly cover: string;
  readonly price: string | null;
}

export function departmentMenu(
  tree: readonly CategoryNode[],
  hrefs: {
    readonly category: (path: readonly string[]) => string;
    readonly department: (id: DepartmentId) => string;
  },
  names: {
    readonly department: (id: DepartmentId) => string;
    readonly group: (id: string) => string;
  },
): MenuDepartment[] {
  const paths = new Map<string, readonly string[]>();
  const walk = (nodes: readonly CategoryNode[], parent: readonly string[]) => {
    for (const node of nodes) {
      const path = [...parent, node.slug];
      paths.set(node.id, path);
      walk(node.children, path);
    }
  };
  walk(tree, []);
  const hrefOf = (node: CategoryNode) => hrefs.category(paths.get(node.id)!);

  return resolveDepartments(tree).map(({ id, icon, tint, cover, groups }) => ({
    id,
    icon,
    tint,
    coverId: cover?.id ?? null,
    name: names.department(id),
    href: hrefs.department(id),
    groups: groups.map((group) => ({
      id: group.id,
      name: group.titled || !group.category ? names.group(group.id) : group.category.name,
      href: group.category ? hrefOf(group.category) : null,
      options: group.options.map((option) => ({
        id: option.id,
        name: option.name,
        href: hrefOf(option),
      })),
    })),
  }));
}

/**
 * Bölüm kartlarının fotoğrafları. Bir ürün birden çok bölümde olabilir (kozmetik "Kadın"da da
 * vardır): önceki kartın ürünü yeniden kullanılmaz, başka adayı olmayan bölüm fotoğrafsız kalır.
 */
export function departmentCovers(
  candidates: readonly (readonly Pick<ListingCard, 'id' | 'cover'>[])[],
): (string | null)[] {
  const used = new Set<string>();
  return candidates.map((cards) => {
    const card = cards.find(({ id, cover }) => cover && !used.has(id));
    if (!card) return null;
    used.add(card.id);
    return card.cover;
  });
}

/**
 * Mağaza görünümünde kategori yolu: "İkinci El" ve "Moda" kökleri sıfır mağaza ürününde yanıltır,
 * yerlerine "Mağazalar" bağlantısı gelir. `depth`: adresi kurmak için yoldaki yeri.
 */
export function storeBreadcrumb<T>(
  categoryKey: string,
  trail: readonly T[],
): { readonly crumb: T; readonly depth: number }[] {
  const world = worldOfCategoryKey(categoryKey);
  const hideRoot = trail.length > 1 && world !== null && worldById(world)?.template === 'grid';
  return trail
    .map((crumb, depth) => ({ crumb, depth }))
    .filter(({ depth }) => !(hideRoot && depth === 0));
}
