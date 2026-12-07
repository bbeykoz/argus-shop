/**
 * E-posta karşılaştırma biçimi: Unicode NFC, kırpılmış, küçük harf. Sağlayıcıya özgü kurallar
 * (Gmail'de nokta yok sayma gibi) uygulanmaz; farklı adresleri birleştirmek hesap ele geçirmeye
 * yol açabilir.
 */
export function normalizeEmail(email: string): string {
  return email.normalize('NFC').trim().toLowerCase();
}
