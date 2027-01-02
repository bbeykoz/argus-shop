import { SKIN_EXTERIOR, SKIN_EXTERIORS, SKIN_FLOAT, SKIN_GAME } from '@argus/config';

/** Örnek CS2 skinleri (ADR-0150): ad ve oyunda çıkabildiği bir aşınma değeri. */
const SKINS: readonly (readonly [name: string, wear: number])[] = [
  ['AK-47 | Redline', 0.1534],
  ['AWP | Asiimov', 0.2281],
  ['M4A1-S | Printstream', 0.0417],
  ['Desert Eagle | Blaze', 0.0093],
  ['USP-S | Kill Confirmed', 0.0862],
  ['AK-47 | Slate', 0.4127],
  ['AWP | Hyper Beast', 0.3318],
  ['Glock-18 | Fade', 0.0276],
  ['M4A4 | Neo-Noir', 0.1129],
  ['P250 | Asiimov', 0.5846],
];
/** Item ilanlarının dörtte biri skindir; kalanı öbür oyunların eşyası. */
const EVERY = 4;

export interface DemoSkin {
  readonly title: string;
  readonly attributes: Readonly<Record<string, unknown>>;
}

/** Sıradaki item ilanı skinse adı ve alanları; değilse null. */
export function demoSkin(categoryKey: string, turn: number): DemoSkin | null {
  if (categoryKey !== 'digital.items' || turn % EVERY !== 1) return null;
  const [name, wear] = SKINS[Math.floor(turn / EVERY) % SKINS.length]!;
  const { value, code } = SKIN_EXTERIORS.find(({ max }) => wear <= max)!;
  return {
    title: `${name} (${code})`,
    attributes: {
      game: SKIN_GAME,
      deliveryType: 'manual',
      [SKIN_EXTERIOR]: value,
      [SKIN_FLOAT]: wear,
    },
  };
}
