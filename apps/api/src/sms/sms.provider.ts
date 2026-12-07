/**
 * SMS gönderim adaptörü. Gerçek sağlayıcı (TR: Netgsm / İleti Merkezi vb., BG: sağlayıcı
 * seçilecek) hesap açılınca bağlanacak; yeni sağlayıcı bu sınıfı genişletir ve
 * `SMS_PROVIDER` ile seçilir.
 */
export abstract class SmsProvider {
  /** @param to E.164 biçiminde numara (+905321234567) */
  abstract send(to: string, text: string): Promise<void>;
}
