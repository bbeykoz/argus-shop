-- Faz 6h: satıcı mağaza sayfası. Kullanıcı çevrimiçi durumunu gizleyebilir (varsayılan görünür).
ALTER TABLE "Profile" ADD COLUMN "showOnlineStatus" BOOLEAN NOT NULL DEFAULT true;
