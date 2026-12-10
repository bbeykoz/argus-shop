/**
 * IP itibarı adaptörü (Faz 7d, ADR-0047): adres VPN, vekil sunucu veya Tor çıkışı mı. Gerçek
 * sağlayıcı sözleşmeyle bağlanacak; yeni sağlayıcı bu sınıfı genişletir ve
 * `IP_REPUTATION_PROVIDER` ile seçilir. Sorgu hatası işlemi durdurmaz: sinyal yok sayılır.
 */
export abstract class IpReputationProvider {
  abstract anonymous(ip: string): Promise<boolean>;
}

/** Geliştirme taklidi: yalnızca belgeleme aralığı 203.0.113.0/24 (TEST-NET-3) anonim. */
export class DevIpReputationProvider extends IpReputationProvider {
  anonymous(ip: string): Promise<boolean> {
    const plain = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
    return Promise.resolve(plain.startsWith('203.0.113.'));
  }
}

export const IP_REPUTATION_PROVIDERS = {
  dev: () => new DevIpReputationProvider(),
} as const;
