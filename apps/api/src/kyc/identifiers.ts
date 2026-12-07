/**
 * Kimlik ve vergi numarası sağlama (checksum) denetimleri. Yalnızca biçimi doğrular; kişinin
 * veya şirketin gerçekten var olduğunu kimlik / sicil sağlayıcısı doğrular.
 */
export type NationalIdType = 'TCKN' | 'EGN';
export type BusinessIdType = 'VKN' | 'TCKN' | 'EIK';

const digits = (value: string) => [...value].map(Number);

/** T.C. Kimlik No (yabancılar için YKN de aynı algoritma). */
export function isValidTckn(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const d = digits(value);
  const odd = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const even = d[1]! + d[3]! + d[5]! + d[7]!;
  const tenth = (((odd * 7 - even) % 10) + 10) % 10;
  const eleventh = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return tenth === d[9] && eleventh === d[10];
}

/** Vergi Kimlik Numarası (10 hane, GİB algoritması). */
export function isValidVkn(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  const d = digits(value);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    const tmp = (d[i]! + 9 - i) % 10;
    let v = (tmp * 2 ** (9 - i)) % 9;
    if (tmp !== 0 && v === 0) v = 9;
    sum += v;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** Bulgar ЕГН (10 hane). Geçerliyse doğum tarihini (UTC gece yarısı) döner. */
export function parseEgn(value: string): Date | undefined {
  if (!/^\d{10}$/.test(value)) return undefined;
  const d = digits(value);
  const weights = [2, 4, 8, 5, 10, 9, 7, 3, 6];
  const check = weights.reduce((sum, w, i) => sum + w * d[i]!, 0) % 11;
  if ((check === 10 ? 0 : check) !== d[9]) return undefined;
  let year = 1900 + Number(value.slice(0, 2));
  let month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  if (month > 40) {
    year += 100;
    month -= 40;
  } else if (month > 20) {
    year -= 100;
    month -= 20;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : undefined;
}

/** Bulgar ЕИК / БУЛСТАТ (9 veya 13 hane). */
export function isValidEik(value: string): boolean {
  if (!/^(\d{9}|\d{13})$/.test(value)) return false;
  const d = digits(value);
  const mod11 = (weightsA: number[], weightsB: number[], offset: number) => {
    let c = weightsA.reduce((s, w, i) => s + w * d[offset + i]!, 0) % 11;
    if (c === 10) c = weightsB.reduce((s, w, i) => s + w * d[offset + i]!, 0) % 11;
    return c === 10 ? 0 : c;
  };
  if (mod11([1, 2, 3, 4, 5, 6, 7, 8], [3, 4, 5, 6, 7, 8, 9, 10], 0) !== d[8]) return false;
  if (value.length === 9) return true;
  return mod11([2, 7, 3, 5], [4, 9, 5, 7], 8) === d[12];
}

export function isValidNationalId(type: NationalIdType, value: string): boolean {
  return type === 'TCKN' ? isValidTckn(value) : parseEgn(value) !== undefined;
}

export function isValidBusinessId(type: BusinessIdType, value: string): boolean {
  const validators: Record<BusinessIdType, (v: string) => boolean> = {
    VKN: isValidVkn,
    TCKN: isValidTckn,
    EIK: isValidEik,
  };
  return validators[type](value);
}

/** Tam yıl olarak yaş (doğum günü geçmediyse bir eksik). */
export function ageOn(birthDate: Date, today: Date): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() &&
      today.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}
