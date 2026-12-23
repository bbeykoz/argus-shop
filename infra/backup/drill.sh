#!/usr/bin/env bash
# Geri yükleme tatbikatı (Faz 9i, ADR-0082). Çalışan compose yığınında:
#   1. tam yedek, ardından yedekten SONRA bir işaret kaydı (WAL'den geri gelmeli);
#   2. veri dizini silinir, son ana kadar geri yüklenir;
#   3. iki market veritabanının parmak izi (her tablonun satır sayısı, defter toplamı) aynı olmalı,
#      işaret kaydı yerinde, her para biriminde defter toplamı sıfır (çift kayıt dengesi).
# Veritabanını siler: yalnızca yerel ve CI. Üretim tatbikatı ayrı sunucuda (runbook).
set -euo pipefail
cd "$(dirname "$0")/../.."

user=${POSTGRES_USER:-argus}
databases=("${DB_NAME_TR:-argus_tr}" "${DB_NAME_BG:-argus_bg}")

sql() { docker compose exec -T postgres psql -U "$user" -d "$1" -v ON_ERROR_STOP=1 -At "${@:2}"; }

fingerprint() {
  for db in "${databases[@]}"; do
    sql "$db" <<'SQL' | sed "s/^/$db|/"
SELECT format('SELECT %L, count(*) FROM %I.%I', tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec
SELECT 'ledger:' || currency, sum("amountMinor") FROM "Posting" GROUP BY currency ORDER BY 1;
SQL
  done
}

echo "== Tam yedek"
infra/backup/backup.sh full

echo "== Yedekten sonra işaret kaydı"
token="drill-$(date +%s)-$RANDOM"
sql "${databases[0]}" -c "CREATE TABLE drill_marker (token text PRIMARY KEY)" \
  -c "INSERT INTO drill_marker VALUES ('$token')" >/dev/null
# Segment kapatılır ve depoya ulaştığı doğrulanır: geri yükleme bu WAL'i yeniden oynatmalı.
sql postgres -c "SELECT pg_switch_wal()" >/dev/null
infra/backup/backup.sh check

before=$(fingerprint)

echo "== Veri dizini silinir, geri yüklenir"
docker compose stop postgres
docker compose run --rm --no-deps -T --entrypoint sh postgres -c \
  'rm -rf "$PGBACKREST_PG1_PATH" && install -d -o postgres -g postgres -m 700 "$PGBACKREST_PG1_PATH" && gosu postgres pgbackrest restore'
docker compose up -d --no-deps --wait postgres

after=$(fingerprint)

failed=0
if [[ "$before" != "$after" ]]; then
  echo "HATA: geri yüklenen veri farklı" >&2
  diff <(echo "$before") <(echo "$after") >&2 || true
  failed=1
fi
if [[ "$(sql "${databases[0]}" -c "SELECT token FROM drill_marker")" != "$token" ]]; then
  echo "HATA: yedekten sonraki işaret kaydı yok (WAL yeniden oynatılmadı)" >&2
  failed=1
fi
unbalanced=$(echo "$after" | awk -F'|' '$2 ~ /^ledger:/ && $3 != 0')
if [[ -n "$unbalanced" ]]; then
  echo "HATA: defter dengesiz: $unbalanced" >&2
  failed=1
fi
sql "${databases[0]}" -c "DROP TABLE drill_marker" >/dev/null

tables=$(echo "$after" | grep -vc '|ledger:' || true)
echo "== Tatbikat: ${#databases[@]} veritabanı, $tables tablo karşılaştırıldı"
if [[ "$failed" -ne 0 ]]; then exit 1; fi
echo "Geri yükleme doğrulandı."
