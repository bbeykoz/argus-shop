# ADR-0087: Dijital kod anahtarı döndürme ve resmî tatil takvimi

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T2-2

## Bağlam

- ADR-0037 dijital kod anahtarının döndürülmesini tasarlamıştı. Okumada eski anahtar denenir, yazma yeni anahtarla yapılır. Ama eski kayıtları yeni anahtara taşıyan iş yoktu, bu yüzden eski anahtar hiç kaldırılamıyordu.
- Kargolama süresi iş günüyle sayılıyor (ADR-0032), ama yalnızca hafta sonu atlanıyordu. Bayramda satıcının süresi işliyordu.

## Karar

### Yeniden şifreleme

- `DigitalRekeyService`, bakım işinin (`sweep`, ADR-0086) bir adımı. Yalnızca `DIGITAL_ENC_KEY_PREVIOUS_*` tanımlıyken çalışır; başka zaman veritabanına dokunmaz.
- Güncel anahtarın önekiyle (`d1.<anahtar kimliği>.`) başlamayan `DigitalCode.codeEnc` ve `Order.accountEnc` kayıtları bulunur, açılır ve yeni anahtarla yazılır. Bağlam (AAD) aynı kalır.
- Her satır koşullu güncellenir (`where: { id, eski değer }`), aynı anda değişen satır atlanır ve iş tekrar çalıştırılabilir.
- Kayıtlar 200'lük sayfalarla, kimlik imleciyle gezilir. Bir çalıştırma en çok 60 saniye sürer, kalanlar sonraki saate kalır.
- Açılamayan satır sayılır (`digitalRekeyFailed`) ve günlüğe yazılır. İş durmaz.
- Döndürme adımları runbook'ta: `docs/runbook/yedekleme-ve-felaket-kurtarma.md`.
- Kişisel veri şifrelemesinin (`PiiCrypto`, `v1` biçimi) anahtar kimliği yok. O yüzden döndürülemez ve bu adıma girmedi (teknik borç).

### Resmî tatiller

- Market ayarına `holidays` eklendi: market saatiyle `YYYY-MM-DD` listesi, tekil ve geçerli tarih. Admin panelinde ayrı bölüm olarak düzenlenir.
- `addBusinessDays` tatil günlerini hafta sonu gibi atlar. Gün market saatine göre belirlenir. Kargolama süresi ve kapıda ödemenin kargolama süresi bu hesabı kullanır.
- Varsayılan liste 2027:
  - TR: ulusal bayramlar, Ramazan Bayramı (9–11 Mart) ve Kurban Bayramı (16–19 Mayıs). Arife ve 28 Ekim yarım gün olduğu için iş günü sayılır.
  - BG: İş Kanunu md. 154'teki günler ve Ortodoks Paskalyası (30 Nisan–3 Mayıs). Hafta sonuna düşen 1 Mayıs 4 Mayıs'a, 25–26 Aralık da 27–28 Aralık'a kayar.
- Dini bayramlar her yıl değişir ve hesapla bulunamaz. Liste yıllık olarak panelden güncellenir. Tarihler haber kaynaklarından alındı; Diyanet takvimi ve Bulgaristan Bakanlar Kurulu kararıyla doğrulanmalı.

## Sonuçlar

- Eski dijital kod anahtarı, yeniden şifreleme bitince güvenle kaldırılabilir.
- Bayramda satıcının kargolama süresi işlemez. Süre sipariş ödendiği anda hesaplanır, bu yüzden liste değişikliği yalnızca yeni siparişleri etkiler.
- 2028 listesi 2027 sonunda eklenmeli; ILERLEME'de takip edilir.
