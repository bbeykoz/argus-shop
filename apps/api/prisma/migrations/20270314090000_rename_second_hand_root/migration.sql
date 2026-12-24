-- Giydirme c2: "İkinci El ve Sıfır" kökü "İkinci El" olur (proje sahibinin kararı, 25.12.2026).
-- Kimlik başlangıç verisinin sabit kimliğidir (stableId('category:secondHand')). Yalnızca eski
-- tohum metni olan satır değişir: yönetim panelinden değiştirilmiş ad korunur. Adres parçası
-- (slug) değişmez; eski bağlantılar çalışmaya devam eder.
UPDATE "Translation"
SET "value" = CASE "locale"
    WHEN 'tr' THEN 'İkinci El'
    WHEN 'bg' THEN 'Втора употреба'
    WHEN 'en' THEN 'Second-hand'
  END
WHERE "entity" = 'CATEGORY'
  AND "entityId" = '4cb8a111-2b87-5a91-9e57-ff31179169c5'
  AND "field" = 'name'
  AND (("locale" = 'tr' AND "value" = 'İkinci El ve Sıfır')
    OR ("locale" = 'bg' AND "value" = 'Втора употреба и нови')
    OR ("locale" = 'en' AND "value" = 'Second-hand & new'));
