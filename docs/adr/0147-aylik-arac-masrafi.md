# ADR-0147: Aracın aylık masrafı

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Göze çarpanlar 9

## Bağlam

Alıcı aracın fiyatını görüyor, sahip olmanın aylık yükünü görmüyordu. Yakıt, vergi, sigorta ve bakım iki benzer araç arasında kararı değiştirir.

## Karar

- **Hesap tarayıcıda, ilanın kendi alanlarıyla yapılır:** yakıt, yıl, motor hacmi ya da güç ve fiyat. Kilometre, tüketim ve yakıt fiyatı ekranda değiştirilebilir; girilen değer kaydedilmez ve sunucuya gitmez.
- **Bütün tutarlar market ayarıdır** (`runningCost`): yakıt fiyatları, vergi basamakları ve yaş çarpanları, sigorta, kasko oranı, bakım, muayene, vinyet. Fiyat değişince kod değil panel değişir.
- **Vergi iki biçimde tanımlanır:** Türkiye'de motor hacmi basamağı (MTV), Bulgaristan'da kilovat başına tutar. Ayrım ayarda durur, kodda ülke dallanması yoktur.
- **Sonuç her yerde "tahmini" yazar.** Muafiyet, hasarsızlık indirimi ve sürücüye göre değişen prim hesaba girmez.
- **Kredi taksiti isteğe bağlıdır** ve mevcut kredi hesabının (ADR-0118) oranlarını kullanır.

## Sonuçlar

- Ayardaki tutarlar Aralık 2026 ortalamalarıdır; yılda en az iki kez (vergi ve sigorta tarifesi değişince) güncellenmelidir.
- Yakıtı ya da yılı yazılmamış araçta düğme görünmez.
