import type { DisplayAttribute } from './api/listing-types';
import { detailTiles } from './digital';

const attribute = (key: string, value: DisplayAttribute['value']): DisplayAttribute => ({
  key,
  type: 'TEXT',
  name: key,
  unit: null,
  value,
  label: null,
});

it('bilgi kutucukları: boş alan gizli, "hayır" görünür, tanınmayan alan genel simgeli', () => {
  const tiles = detailTiles([
    attribute('game', 'valorant'),
    attribute('server', ''),
    attribute('firstMail', false),
    attribute('constructor', 'x'),
  ]);
  expect(tiles.map((tile) => [tile.attribute.key, tile.icon])).toEqual([
    ['game', 'game-controller-outline'],
    ['firstMail', 'mail-outline'],
    ['constructor', 'pricetag-outline'],
  ]);
});
