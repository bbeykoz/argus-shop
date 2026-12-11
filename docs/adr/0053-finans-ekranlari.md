# ADR-0053: Finans ekranları

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 8b

## Bağlam

Faz 5'te para hareketlerinin altyapısı kuruldu:

- çift kayıtlı defter (ADR-0030)
- kuruluş komutları için outbox (`PaymentCommand`)
- para çekme ve personel onayı (ADR-0034)
- günlük mutabakat (ADR-0035)

Ancak finans ekibinin bu kayıtları göreceği ve müdahale edeceği bir ekran yoktu:

- Çekim onayı yalnızca API ucuyla ve `ADMIN` rolüyle yapılabiliyordu.
- Başarısız komutlar (`FAILED`) yalnızca veritabanında görülüyordu. Yeniden denemenin veya elle kapatmanın yolu yoktu.
- Mutabakat farkları listeleniyordu ama çözüldü işaretlenemiyordu.
- Market bazında tahsilat, komisyon ve iade özetini gösteren bir pano yoktu.

Proje sahibinin kararları (11.12.2026):

- Tüm finans ekranları ve eylemleri `FINANCE` rolüne açıktır. `ADMIN` her rolü kapsadığı için o da erişir.
- Başarısız komut için iki eylem vardır: yeniden dene ve elle çözüldü.

## Karar

### Modül ve yetki

- Yeni `finance` modülü oluşturulur. Uçlar `GET|POST /v1/admin/:market/...` altındadır ve `@RequireStaff('FINANCE')` ister.
- Faz 5'teki `FinanceAdminController` (`withdrawals`, `reconciliation/issues`) bu modüle taşınır. Uç adresleri aynı kalır. Gerekli rol `ADMIN`'den `FINANCE`'e iner.
- Personel yalnızca yönettiği marketin kayıtlarını görür. Başka marketin kimliği (`bg_...`) 404 döner.

### Finans panosu

`GET finance/overview?from&to` şunları döner:

- **Dönem toplamları** (defterden): tahsilat (`ESCROW` girişleri), satıcıya ödeme (`PAYOUTS_SENT` girişleri), komisyon geliri (`PLATFORM_COMMISSION` net), iade (`REFUNDS` girişleri), kapıda ödeme (`COD_COURIER` girişleri).
- **Günlük seriler:** aynı beş seri gün gün. Günler marketin saat dilimindedir (`AT TIME ZONE`). Hareket olmayan günler sıfırla doldurulur.
- **Anlık bakiyeler:** güvenli ödemede bekleyen, satıcıların çekilebilir bakiyesi, aktarımda olan para çekme.
- **İade oranı:** tutar bazında (iade / tahsilat) ve sipariş bazında (dönemde `REFUNDED` olan / `COMPLETED` veya `REFUNDED` olan sipariş). Değerler baz puandır. Payda sıfırsa `null` döner.
- **Bekleyen işler:** incelemedeki çekim, başarısız çekim, başarısız komut, açık mutabakat farkı.

Dönem kuralları:

- Varsayılan dönem, bugün dahil son 30 gündür.
- Dönem en fazla 366 gündür.
- Ters verilen aralık düzeltilir. Gelecek tarih bugüne çekilir.

Bakiye saklanmaz. Pano her istekte defter satırlarını toplar (ADR-0030). Tarih filtresi için `JournalEntry(createdAt)` indeksi, sipariş sonuçları için `OrderEvent(to, createdAt)` indeksi eklenir.

### Para çekme kuyruğu

`GET withdrawals?status=REVIEW|PENDING|FAILED` her talep için şunları gösterir:

- tutar ve ücret
- maskeli IBAN
- satıcının adı, hesap durumu, KYC seviyesi ve hesap yaşı

Kararlar:

- Onay ve ret Faz 5'teki `WithdrawalsService` kurallarıyla çalışır. Ret gerekçesi (10–500 karakter) satıcıya gösterilir. Tutar defterde satıcının bakiyesine geri yazılır.
- Her karar denetim kaydına yazılır: `finance.withdrawal_approved` veya `finance.withdrawal_rejected`.

### Başarısız kuruluş komutları

Defter, durum geçişiyle aynı işlemde yazılır. Komut yalnızca kuruluşa gönderilecek işi taşır. Bu yüzden iki eylemin hiçbiri defteri değiştirmez.

- **Yeniden dene:** yalnızca `FAILED` komut koşullu güncellemeyle `PENDING` olur ve deneme sayısı sıfırlanır. Ardından kuyruğa girer. Komut kimliği kuruluşta tekrar anahtarıdır. Bu yüzden işlem kuruluşta iki kez uygulanmaz. Kuyruk iş kimliği (`command-<id>`) tamamlanan veya düşen işte silinir; komut yeniden eklenebilir.
- **Elle çözüldü:** işlem kuruluş panelinde elle yapıldıysa komut notla (10–500 karakter) `DONE` yapılır. `resolvedAt`, `resolvedById` ve `resolutionNote` saklanır. Mutabakat bu komutu tamamlanmış sayar ve kuruluş raporuyla eşleştirir.
- Durum uygun değilse 409, komut yoksa 404 döner.
- Denetim kaydı eylemleri: `finance.command_retried` ve `finance.command_resolved`.

### Mutabakat farkları

- `GET reconciliation/issues?view=open|resolved` açık veya çözülen farkları listeler.
- `POST reconciliation/issues/:id/resolve` farkı notla çözüldü işaretler. Yalnızca açık fark işaretlenir. İşaret defteri değiştirmez.
- Denetim kaydı eylemi: `finance.reconciliation_resolved`.

### Yönetim paneli

Dört yeni sayfa eklenir. Menüde yalnızca `FINANCE` ve `ADMIN` rolleri görür.

- **Finans:** dönem formu, bekleyen işler kartları (ilgili listeye bağlantı), anlık bakiyeler, dönem toplamları ve iade oranı. Ayrıca tahsilat ve komisyon için günlük sütun grafiği ve tablo görünümü. Grafik tek serilidir; değerler üzerine gelince ve tabloda okunur.
- **Para çekme:** görünüm sekmeleri; incelemedeki talepte onay düğmesi ve ret formu.
- **Kuruluş komutları:** başarısız ve elle çözülen; yeniden dene düğmesi ve çözüm notu formu.
- **Mutabakat:** açık ve çözülen farklar; açıklama formu.

## Sonuçlar

- Finans ekibi çekim, komut ve mutabakat işlerini panelden yürütür. Her karar denetim kaydındadır.
- Pano her istekte defteri toplar. Hacim büyüyünce günlük özet tablosu veya materyalleştirilmiş görünüm gerekir (teknik borç).
- Dönemsel komisyon raporu (.xlsx) ve DAC7 dışa aktarımı 8c'de gelir.
