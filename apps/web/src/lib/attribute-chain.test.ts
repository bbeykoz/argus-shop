import { describe, expect, it, vi } from 'vitest';
import { settleChain, type ChainOption, type OptionsOf } from './attribute-chain';
import type { FilterAttribute } from './search-url';

const CHAIN: readonly FilterAttribute[] = [
  { key: 'brand', type: 'SELECT', name: 'Marka', dependsOn: null },
  { key: 'series', type: 'SELECT', name: 'Seri', dependsOn: 'brand' },
  { key: 'model', type: 'SELECT', name: 'Model', dependsOn: 'series' },
];
const OPTIONS: Record<string, readonly ChainOption[]> = {
  'brand:': [
    { value: 'bmw', label: 'BMW' },
    { value: 'renault', label: 'Renault' },
  ],
  'series:bmw': [{ value: 'bmw-3-series', label: '3 Serisi' }],
  'series:renault': [
    { value: 'renault-clio', label: 'Clio' },
    // Panelden eklenen, öneki olmayan değer.
    { value: 'spring', label: 'Spring' },
  ],
  'model:bmw-3-series': [{ value: 'bmw-3-series-320i', label: '320i' }],
};
const optionsOf = (key: string, parent: string | null) =>
  Promise.resolve(OPTIONS[`${key}:${parent ?? ''}`] ?? []);
const settle = (
  filters: Record<string, readonly string[]>,
  inPath = 0,
  load: OptionsOf = optionsOf,
) =>
  settleChain({
    chain: CHAIN,
    filters: Object.fromEntries(Object.entries(filters).map(([k, values]) => [k, { values }])),
    inPath,
    optionsOf: load,
  });

describe('settleChain', () => {
  it('yoldaki değerlerin etiketleri', async () => {
    expect(
      await settle({ brand: ['bmw'], series: ['bmw-3-series'], model: ['bmw-3-series-320i'] }, 3),
    ).toEqual({
      filters: {
        brand: { values: ['bmw'] },
        series: { values: ['bmw-3-series'] },
        model: { values: ['bmw-3-series-320i'] },
      },
      labels: ['BMW', '3 Serisi', '320i'],
    });
  });

  it('yolda olmayan marka ya da başka markanın serisi: null', async () => {
    expect(await settle({ brand: ['zzz'] }, 1)).toBeNull();
    expect(await settle({ brand: ['bmw'], series: ['bmw-clio'] }, 2)).toBeNull();
  });

  it('marka değişince eski seri ve modeli düşer', async () => {
    expect(
      await settle({
        brand: ['renault'],
        series: ['bmw-3-series', 'spring'],
        model: ['bmw-3-series-320i'],
      }),
    ).toEqual({
      filters: { brand: { values: ['renault'] }, series: { values: ['spring'] } },
      labels: [],
    });
  });

  it('birden çok markada her markanın serisi kalır; öneki uyan değer için liste istenmez', async () => {
    const load = vi.fn(optionsOf);
    const result = await settle(
      { brand: ['renault', 'bmw'], series: ['bmw-3-series', 'renault-clio'] },
      0,
      load,
    );
    expect(result!.filters.series).toEqual({ values: ['bmw-3-series', 'renault-clio'] });
    expect(load).not.toHaveBeenCalled();
  });

  it('tek üst seçimde önek yetmez: başka oyunun sunucusu düşer (metin2 / metin2-pvp)', async () => {
    const games: Record<string, readonly ChainOption[]> = {
      'game:': [
        { value: 'metin2', label: 'Metin2' },
        { value: 'metin2-pvp', label: 'Metin2 PvP' },
      ],
      'gameServer:metin2-pvp': [{ value: 'metin2-pvp-ahir2', label: 'Ahir2' }],
    };
    const server = (game: string) =>
      settleChain({
        chain: [
          { key: 'game', type: 'SELECT', name: 'Oyun', dependsOn: null },
          { key: 'gameServer', type: 'SELECT', name: 'Sunucu', dependsOn: 'game' },
        ],
        filters: { game: { values: [game] }, gameServer: { values: ['metin2-pvp-ahir2'] } },
        inPath: 0,
        optionsOf: (key, parent) => Promise.resolve(games[`${key}:${parent ?? ''}`] ?? []),
      });
    expect((await server('metin2'))!.filters).toEqual({ game: { values: ['metin2'] } });
    expect((await server('metin2-pvp'))!.filters.gameServer).toEqual({
      values: ['metin2-pvp-ahir2'],
    });
  });

  it('liste alınamazsa adres reddedilmez, süzgeç değişmez', async () => {
    const failing = () => Promise.resolve(null);
    expect(await settle({ brand: ['bmw'], series: ['renault-clio'] }, 2, failing)).toEqual({
      filters: { brand: { values: ['bmw'] }, series: { values: ['renault-clio'] } },
      labels: ['bmw', 'renault-clio'],
    });
  });
});
