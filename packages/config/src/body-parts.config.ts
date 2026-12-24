/**
 * Boya/değişen parça şeması (giydirme b2): otomobil kategorisindeki parça alanları ve araç
 * şemasındaki yerleri. Alanlar katalogda sıradan `SELECT` alanlarıdır; hangisinin parça olduğu
 * burada tutulur (veritabanında grup sütunu yok).
 */
export const BODY_STATES = ['original', 'localPaint', 'painted', 'replaced'] as const;
export type BodyState = (typeof BODY_STATES)[number];

export type BodyPartId =
  | 'hood'
  | 'roof'
  | 'trunk'
  | 'frontBumper'
  | 'rearBumper'
  | 'frontLeftFender'
  | 'frontRightFender'
  | 'rearLeftFender'
  | 'rearRightFender'
  | 'frontLeftDoor'
  | 'frontRightDoor'
  | 'rearLeftDoor'
  | 'rearRightDoor';

export interface BodyPart {
  /** İlanın `attributes` JSON'undaki alan anahtarı. */
  readonly key: string;
  /** Şemadaki parça. */
  readonly part: BodyPartId;
}

export const BODY_PARTS: readonly BodyPart[] = [
  { key: 'bodyFrontBumper', part: 'frontBumper' },
  { key: 'bodyHood', part: 'hood' },
  { key: 'bodyRoof', part: 'roof' },
  { key: 'bodyTrunk', part: 'trunk' },
  { key: 'bodyRearBumper', part: 'rearBumper' },
  { key: 'bodyFrontLeftFender', part: 'frontLeftFender' },
  { key: 'bodyFrontLeftDoor', part: 'frontLeftDoor' },
  { key: 'bodyRearLeftDoor', part: 'rearLeftDoor' },
  { key: 'bodyRearLeftFender', part: 'rearLeftFender' },
  { key: 'bodyFrontRightFender', part: 'frontRightFender' },
  { key: 'bodyFrontRightDoor', part: 'frontRightDoor' },
  { key: 'bodyRearRightDoor', part: 'rearRightDoor' },
  { key: 'bodyRearRightFender', part: 'rearRightFender' },
];

const KEYS = new Set(BODY_PARTS.map((p) => p.key));

export function isBodyPartKey(key: string): boolean {
  return KEYS.has(key);
}

/** Parça alanlarının tanımlı olduğu kategori (altındakiler de alır). */
export const BODY_PART_CATEGORY = 'vehicles.cars';

export function hasBodyParts(categoryKey: string): boolean {
  return categoryKey === BODY_PART_CATEGORY || categoryKey.startsWith(`${BODY_PART_CATEGORY}.`);
}
