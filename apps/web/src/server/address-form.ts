/** Teslim adresi alanları (`address.*`): tek ürünlü ve sepetli ödeme aynı alanları gönderir. */
const FIELDS = {
  ADDRESS: ['fullName', 'phone', 'placeId', 'neighborhood', 'line', 'postalCode'],
  POINT: ['fullName', 'phone', 'carrier', 'pointCode'],
} as const;
const ALL = ['kind', ...new Set([...FIELDS.ADDRESS, ...FIELDS.POINT])];

export interface AddressForm {
  /** Hata olursa forma geri yazılan değerler. */
  readonly values: Record<string, string>;
  /** API gövdesi: seçilen türün dolu alanları. */
  readonly address: Record<string, string>;
}

export function readAddress(form: FormData): AddressForm {
  const value = (field: string) => String(form.get(`address.${field}`) ?? '').trim();
  const kind = value('kind') === 'POINT' ? 'POINT' : 'ADDRESS';
  const address: Record<string, string> = { kind };
  for (const field of FIELDS[kind]) if (value(field)) address[field] = value(field);
  const values = Object.fromEntries(ALL.map((f) => [`address.${f}`, value(f)]));
  // "Bu adresi kaydet" kutusu (yalnızca yeni adreste).
  if (form.get('saveAddress') === '1') values.saveAddress = '1';
  return { values, address };
}
