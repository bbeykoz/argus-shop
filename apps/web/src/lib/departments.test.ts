import { DEPARTMENTS } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { departmentCovers, departmentMenu, storeBreadcrumb } from './departments';
import type { CategoryNode } from './listing-api';

const node = (key: string, children: CategoryNode[] = []): CategoryNode => ({
  id: `id-${key}`,
  key,
  name: `Ad ${key}`,
  slug: key.split('.').at(-1)!.toLowerCase(),
  listingType: 'PHYSICAL',
  icon: null,
  children,
});
const tree = [
  node('fashion', [
    node('fashion.women', [
      node('fashion.women.tops', [node('fashion.women.tops.tshirts')]),
      node('fashion.women.outerwear', [node('fashion.women.outerwear.coats')]),
    ]),
  ]),
];
const hrefs = {
  category: (path: readonly string[]) => `/tr/${path.join('/')}?store=1`,
  department: (id: string) => `/tr/arama?dept=${id}`,
};
const names = { department: (id: string) => `B-${id}`, group: (id: string) => `G-${id}` };

describe('departmentMenu', () => {
  it('seçenek kökten adres alır; başlık kategoriden ya da çeviriden', () => {
    const [women] = departmentMenu(tree, hrefs, names);
    expect(women).toMatchObject({
      id: 'women',
      name: 'B-women',
      href: '/tr/arama?dept=women',
      coverId: 'id-fashion.women',
    });
    expect(women!.groups).toEqual([
      {
        id: 'clothing',
        name: 'G-clothing',
        href: null,
        options: [
          {
            id: 'id-fashion.women.tops.tshirts',
            name: 'Ad fashion.women.tops.tshirts',
            href: '/tr/fashion/women/tops/tshirts?store=1',
          },
        ],
      },
      {
        id: 'outerwear',
        name: 'Ad fashion.women.outerwear',
        href: '/tr/fashion/women/outerwear?store=1',
        options: [expect.objectContaining({ name: 'Ad fashion.women.outerwear.coats' })],
      },
    ]);
  });

  it('çeviriden gelen her grup başlığının üç dilde metni var', async () => {
    for (const locale of ['tr', 'bg', 'en']) {
      const messages = (
        (await import(`../../../../packages/i18n/locales/${locale}/web.json`)) as {
          default: { departments: { names: object; groups: object } };
        }
      ).default.departments;
      for (const { id, groups } of DEPARTMENTS) {
        expect(messages.names, `${locale}.${id}`).toHaveProperty(id);
        for (const group of groups) {
          // Başlık kategorisi markette kapalı, dışındaki seçenek açık olabilir (ör. "Oyuncak").
          const outside = group.options?.some((key) => !key.startsWith(`${group.category}.`));
          if (group.titled || !group.category || outside) {
            expect(messages.groups, `${locale}.${group.id}`).toHaveProperty(group.id);
          }
        }
      }
    }
  });
});

describe('storeBreadcrumb', () => {
  const crumb = (name: string) => ({ id: name, name, slug: name });

  it('ikinci el dünyasının kökü "Mağazalar"a yerini bırakır; kendi kökleri kalır', () => {
    const trail = [crumb('ikinci-el'), crumb('elektronik'), crumb('telefon')];
    expect(storeBreadcrumb('secondHand.electronics.phones', trail)).toEqual([
      { crumb: trail[1], depth: 1 },
      { crumb: trail[2], depth: 2 },
    ]);
    const own = [crumb('kozmetik'), crumb('makyaj')];
    expect(storeBreadcrumb('cosmetics.makeup', own).map((c) => c.depth)).toEqual([0, 1]);
    // Kökün kendi sayfasında kök kalır: yol boş olmaz.
    expect(storeBreadcrumb('secondHand', [crumb('ikinci-el')])).toHaveLength(1);
  });
});

describe('departmentCovers', () => {
  const card = (id: string, cover: string | null = `/${id}.webp`) => ({ id, cover });

  it('aynı ürünü iki bölümde göstermez, fotoğrafsız ürünü atlar', () => {
    expect(
      departmentCovers([
        [card('cream'), card('dress')],
        [card('bare', null), card('cream'), card('lipstick')],
        [card('cream')],
        [],
      ]),
    ).toEqual(['/cream.webp', '/lipstick.webp', null, null]);
  });
});
