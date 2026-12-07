# Takip prompt'ları

Her fazın başında ve sonunda bu kalıpları Claude'a yazabilirsin.

## Bölüm 5 — Her faz için takip prompt'ları

**Faz başlatma:** "CLAUDE.md'deki proje kurallarına uyarak Faz \[N\]'i başlat. Önce dosya yapısı, veri modeli değişiklikleri, API uç noktaları ve riskleri içeren kısa bir plan sun. Onayımdan sonra uygula."

**Faz sonu kontrolü:** "Faz \[N\]'in kabul kriterlerini tek tek kontrol et. Her biri için kanıt göster (test adı, komut çıktısı veya ekran). Eksik olan varsa listele ve tamamla."

**Güvenlik incelemesi:** "Bu fazda yazılan kodu OWASP Top 10 açısından incele. Yetki atlama, IDOR, injection, rate limit eksikliği ve gizli bilgi sızıntısı ara. Bulguları önem sırasıyla listele ve düzelt."

**Ödeme senaryo testi (Faz 5 sonrası):** "Escrow akışı için şu senaryoların uçtan uca testlerini yaz: başarılı satış, satıcı kargolamadı, alıcı onaylamadı (otomatik onay), kısmi iade, uyuşmazlıkta satıcı lehine karar, aynı webhook'un iki kez gelmesi, sağlayıcı zaman aşımı. Her testte ledger dengesini doğrula."

**Dokümantasyon:** "Bu fazda eklenen modüller için README, OpenAPI (Swagger) dokümanı ve gerekiyorsa bir ADR yaz. CLAUDE.md'yi yeni kurallarla güncelle."

**Sonraki faza geçiş:** "Faz \[N\] tamamlandı. Değişiklikleri özetle, teknik borcu listele ve Faz \[N+1\] için hazırlık notları çıkar."
