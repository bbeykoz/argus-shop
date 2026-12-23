#!/usr/bin/env bash
# Kasa dökümü (Faz 9i, ADR-0083). Her market veritabanı için:
#   pg_dump (özel biçim) → age ile açık anahtara şifreleme → kilitli kasa kovası (rclone).
# Sunucuda yalnızca açık anahtar (BACKUP_VAULT_RECIPIENT) var: ele geçen sunucu kasadaki dökümleri
# okuyamaz; kova kilidi yüzünden 30 gün silemez de. Nesne adı zaman damgalı: kilitli nesnenin
# üzerine yazılamaz. Yazdığı nesne adlarını satır satır basar.
set -euo pipefail
cd "$(dirname "$0")/../.."

user=${POSTGRES_USER:-argus}
databases=("${DB_NAME_TR:-argus_tr}" "${DB_NAME_BG:-argus_bg}")
stamp=$(date -u +%Y%m%dT%H%M%SZ)
# Tatbikat geçici bir anahtar çifti kullanır; normalde konteynerin ortamındaki açık anahtar.
recipient=()
if [[ -n "${VAULT_RECIPIENT:-}" ]]; then recipient=(-e "BACKUP_VAULT_RECIPIENT=$VAULT_RECIPIENT"); fi

for db in "${databases[@]}"; do
  key="$db/$stamp.dump.age"
  docker compose exec -T -u postgres ${recipient[@]+"${recipient[@]}"} postgres sh -c '
    set -eo pipefail
    if [ -z "$BACKUP_VAULT_RECIPIENT" ]; then echo "BACKUP_VAULT_RECIPIENT boş" >&2; exit 1; fi
    pg_dump -U "$1" -d "$2" -Fc | age -r "$BACKUP_VAULT_RECIPIENT" \
      | rclone rcat "vault:$BACKUP_VAULT_BUCKET/$3"
  ' sh "$user" "$db" "$key"
  echo "$key"
done
