import { describe, expect, it } from 'vitest';
import { daysLeft, detailTiles, gameOfListing, skinOfListing } from './game-detail';
import type { DisplayAttribute } from './listing-api';

const attribute = (
  key: string,
  value: DisplayAttribute['value'],
  label: string | null = null,
): DisplayAttribute => ({ key, type: 'TEXT', name: key, unit: null, value, label });

describe('oyun ilanı', () => {
  const attributes = [
    attribute('game', 'valorant', 'Valorant'),
    attribute('deliveryType', 'account', 'Hesap devri'),
    attribute('rank', 'Immortal'),
    attribute('server', ''),
    attribute('firstMail', false),
    attribute('newField', 'x'),
  ];

  it('kutucuklar: dolu alanlar simgesiyle; oyun ve teslim başka yerde', () => {
    expect(detailTiles(attributes).map((tile) => [tile.attribute.key, tile.icon])).toEqual([
      ['rank', 'trophy'],
      // "Hayır" da bilgidir.
      ['firstMail', 'mail'],
      ['newField', 'tag'],
    ]);
  });

  it('oyun seçilmemiş ilanda (Freelancer, Yazılım) oyun yok', () => {
    expect(gameOfListing(attributes)).toEqual({ value: 'valorant', name: 'Valorant' });
    expect(gameOfListing(attributes.slice(1))).toBeNull();
  });

  it('kalan gün yukarı yuvarlanır; biten ve süresiz ilanda yok', () => {
    const now = new Date('2026-12-27T12:00:00Z');
    expect(daysLeft('2026-12-29T13:00:00Z', now)).toBe(3);
    expect(daysLeft('2026-12-27T12:00:01Z', now)).toBe(1);
    expect(daysLeft('2026-12-27T12:00:00Z', now)).toBeNull();
    expect(daysLeft(null, now)).toBeNull();
  });

  it('CS2 skini: dış görünüm ve aşınma değeri kutucukta değil, çubukta', () => {
    const skin = [
      attribute('skinExterior', 'cs2-ft', 'Görevde kullanılmış (FT)'),
      attribute('skinFloat', 0.1534),
    ];
    expect(detailTiles(skin)).toEqual([]);
    expect(skinOfListing(skin)).toMatchObject({
      exterior: { code: 'FT' },
      name: 'Görevde kullanılmış (FT)',
      wear: 0.1534,
    });
    expect(skinOfListing(skin.slice(0, 1))?.wear).toBeNull();
    expect(skinOfListing(attributes)).toBeNull();
  });
});
