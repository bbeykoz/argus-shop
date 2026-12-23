#!/usr/bin/env bash
# Geri yükleme tatbikatı (Faz 9i, ADR-0082, ADR-0083). Çalışan compose yığınında:
#   1. API durdurulur (tatbikat boyunca veri yazılmasın), tam yedek alınır, ardından yedekten
#      SONRA bir işaret kaydı yazılır (WAL'den geri gelmeli);
#   2. veri dizini silinir, son ana kadar geri yüklenir;
#   3. iki market veritabanının parmak izi (her tablonun satır sayısı, defter toplamı) aynı olmalı,
#      işaret kaydı yerinde, her para biriminde defter toplamı sıfır (çift kayıt dengesi);
#   4. kasa: geçici anahtar çiftiyle şifreli döküm kasaya yazılır, geri okunup çözülür, boş bir
#      veritabanına açılır; parmak izi kaynakla aynı olmalı.
# Veritabanını siler: yalnızca yerel ve CI. Üretim tatbikatı ayrı sunucuda (runbook).
set -euo pipefail
cd "$(dirname "$0")/../.."

user=${POSTGRES_USER:-argus}
databases=("${DB_NAME_TR:-argus_tr}" "${DB_NAME_BG:-argus_bg}")
scratch=vault_drill

sql() { docker compose exec -T postgres psql -U "$user" -d "$1" -v ON_ERROR_STOP=1 -At "${@:2}"; }

# Her tablonun satır sayısı ve para birimine göre defter toplamı; satır başı "tablo|değer".
fingerprint_of() {
  sql "$1" <<'SQL'
SELECT format('SELECT %L, count(*) FROM %I.%I', tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec
SELECT 'ledger:' || currency, sum("amountMinor") FROM "Posting" GROUP BY currency ORDER BY 1;
SQL
}

fingerprint() {
  for db in "${databases[@]}"; do fingerprint_of "$db" | sed "s/^/$db|/"; done
}

failed=0
fail() {
  echo "HATA: $*" >&2
  failed=1
}

echo "== API durdurulur (tatbikat sonunda yeniden başlar)"
docker compose stop api
trap 'docker compose up -d --no-deps --wait api >/dev/null' EXIT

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

if [[ "$before" != "$after" ]]; then
  fail "geri yüklenen veri farklı"
  diff <(echo "$before") <(echo "$after") >&2 || true
fi
if [[ "$(sql "${databases[0]}" -c "SELECT token FROM drill_marker")" != "$token" ]]; then
  fail "yedekten sonraki işaret kaydı yok (WAL yeniden oynatılmadı)"
fi
unbalanced=$(echo "$after" | awk -F'|' '$2 ~ /^ledger:/ && $3 != 0')
if [[ -n "$unbalanced" ]]; then fail "defter dengesiz: $unbalanced"; fi
sql "${databases[0]}" -c "DROP TABLE drill_marker" >/dev/null

echo "== Kasa: şifreli döküm, geri okuma, boş veritabanına açma"
identity=$(docker compose exec -T postgres age-keygen 2>/dev/null)
recipient=$(grep -o 'age1[0-9a-z]*' <<<"$identity")
objects=()
while IFS= read -r object; do objects+=("$object"); done < <(VAULT_RECIPIENT=$recipient infra/backup/vault.sh)
for index in "${!databases[@]}"; do
  db=${databases[$index]}
  object=${objects[$index]:-}
  if [[ "$object" != "$db/"* ]]; then
    fail "$db için kasa nesnesi yok"
    continue
  fi
  sql postgres -c "DROP DATABASE IF EXISTS $scratch" -c "CREATE DATABASE $scratch" >/dev/null
  # Gizli anahtar yalnızca bu komutun ortamında ve geçici dosyada; kasadaki nesne değişmez.
  docker compose exec -T -u postgres -e "VAULT_IDENTITY=$identity" postgres sh -c '
    set -eo pipefail
    key=$(mktemp) && trap "rm -f $key" EXIT && printf "%s\n" "$VAULT_IDENTITY" > "$key"
    rclone cat "vault:$BACKUP_VAULT_BUCKET/$1" | age -d -i "$key" \
      | pg_restore -U "$2" -d "$3" --no-owner --exit-on-error
  ' sh "$object" "$user" "$scratch"
  if [[ "$(fingerprint_of "$db")" != "$(fingerprint_of "$scratch")" ]]; then
    fail "$db kasa dökümü kaynakla aynı değil"
  fi
  sql postgres -c "DROP DATABASE $scratch" >/dev/null
done

tables=$(echo "$after" | grep -vc '|ledger:' || true)
echo "== Tatbikat: ${#databases[@]} veritabanı, $tables tablo, ${#objects[@]} kasa dökümü karşılaştırıldı"
if [[ "$failed" -ne 0 ]]; then exit 1; fi
echo "Geri yükleme doğrulandı."
