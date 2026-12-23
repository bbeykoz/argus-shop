#!/usr/bin/env bash
# PostgreSQL yedeği (Faz 9i, ADR-0082). Sunucuda systemd zamanlayıcısı çalıştırır:
#   infra/backup/backup.sh full|diff   yedek al; 30 günü aşan yedekler ve WAL'ler silinir
#   infra/backup/backup.sh check       WAL arşiv zincirini doğrula (segmentin depoya ulaştığını)
#   infra/backup/backup.sh info        yedek listesi ve geri dönülebilecek en eski an
#   infra/backup/backup.sh vault       kilitli kasaya günlük şifreli döküm (ADR-0083)
# BACKUP_HEARTBEAT_URL ayarlıysa iş başına sinyal gider: başarıda <adres>/<iş>, hatada
# <adres>/<iş>/fail (Healthchecks.io ping-key + slug biçimi). Zamanlayıcı hiç çalışmazsa da
# izleme servisi beklenen sinyal gelmediği için alarm verir.
# Üretimde COMPOSE_FILE ile R2 eki seçilir: compose.yaml:infra/backup/compose.r2.yaml
set -euo pipefail
cd "$(dirname "$0")/../.."

pgbackrest() { docker compose exec -T -u postgres postgres pgbackrest "$@"; }

job=${1:-}
heartbeat() {
  if [[ -n "${BACKUP_HEARTBEAT_URL:-}" ]]; then
    curl -fsS -m 10 --retry 3 -o /dev/null "${BACKUP_HEARTBEAT_URL%/}/$job$1" || true
  fi
}
trap 'heartbeat /fail' ERR

case "$job" in
  full | diff)
    # Yeni kurulumda depo bölümü yoksa oluşturulur; varsa yalnızca doğrulanır.
    pgbackrest stanza-create
    pgbackrest --type="$job" backup
    ;;
  check) pgbackrest check ;;
  info) pgbackrest info ;;
  vault) infra/backup/vault.sh ;;
  *)
    echo "kullanım: $0 full|diff|check|info|vault" >&2
    exit 2
    ;;
esac
heartbeat ''
