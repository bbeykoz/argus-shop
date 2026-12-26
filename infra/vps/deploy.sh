#!/usr/bin/env bash
# Deneme sunucusunu bir sürüme geçirir: kodu ve o sürümün hazır imajlarını çeker, açar.
#   infra/vps/deploy.sh feat/giydirme-e1
# Yalnızca `argus-shop` projesine dokunur. `docker system prune` gibi makine geneli komut kullanma:
# sunucuda başka bir proje de var.
set -euo pipefail
cd "$(dirname "$0")/../.."
ref=${1:?kullanım: deploy.sh <dal veya sürüm>}
git fetch -q origin "$ref"
git checkout -q --detach FETCH_HEAD
TAG=$(git rev-parse HEAD)
export TAG
compose=(docker compose -f compose.yaml -f infra/vps/compose.yaml)
"${compose[@]}" pull --quiet
"${compose[@]}" up -d --no-build --remove-orphans --wait --wait-timeout 600
"${compose[@]}" ps -a --format '{{.Service}} {{.Status}}'
# Eski sürümlerin imajları: yalnızca bu deponunkiler.
docker images ghcr.io/bbeykoz/argus-shop --format '{{.Repository}}:{{.Tag}}' |
  grep -v -- "-$TAG\$" | xargs -r docker rmi >/dev/null 2>&1 || true
