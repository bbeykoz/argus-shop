#!/usr/bin/env bash
# PostgreSQL yedeği (Faz 9i, ADR-0082). Sunucuda systemd zamanlayıcısı çalıştırır:
#   infra/backup/backup.sh full|diff   yedek al; 30 günü aşan yedekler ve WAL'ler silinir
#   infra/backup/backup.sh check       WAL arşiv zincirini doğrula (segmentin depoya ulaştığını)
#   infra/backup/backup.sh info        yedek listesi ve geri dönülebilecek en eski an
# Üretimde COMPOSE_FILE ile R2 eki seçilir: compose.yaml:infra/backup/compose.r2.yaml
set -euo pipefail
cd "$(dirname "$0")/../.."

pgbackrest() { docker compose exec -T -u postgres postgres pgbackrest "$@"; }

case "${1:-}" in
  full | diff)
    # Yeni kurulumda depo bölümü yoksa oluşturulur; varsa yalnızca doğrulanır.
    pgbackrest stanza-create
    pgbackrest --type="$1" backup
    ;;
  check) pgbackrest check ;;
  info) pgbackrest info ;;
  *)
    echo "kullanım: $0 full|diff|check|info" >&2
    exit 2
    ;;
esac
