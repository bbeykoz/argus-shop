#!/usr/bin/env bash
# Deneme sunucusunun sırlarını bir kez üretir (/opt/argus-shop/.env). Var olan dosyaya dokunmaz.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -e .env ] && { echo ".env zaten var, değişmedi"; exit 0; }
domain=${1:?kullanım: init-env.sh <alan adı>}
key() { openssl rand -base64 32; }
hex() { openssl rand -hex 24; }
umask 077
{
  echo "VPS_DOMAIN=$domain"
  echo "IMAGE=ghcr.io/bbeykoz/argus-shop"
  echo "MARKET_HOSTS=$domain=TR,tr.$domain=TR,bg.$domain=BG"
  echo "APP_BASE_URL_TR=https://tr.$domain"
  echo "APP_BASE_URL_BG=https://bg.$domain"
  echo "REALTIME_PUBLIC_URL=https://$domain"
  echo "STORAGE_PUBLIC_URL=https://$domain"
  echo "MAIL_FROM=Argus <no-reply@$domain>"
  echo "SENTRY_ENVIRONMENT=deneme"
  echo "ES_JAVA_OPTS=-Xms400m -Xmx400m"
  echo "AUTH_THROTTLE_LIMIT=20"
  echo "THROTTLE_LIMIT=600"
  echo "S3_ACCESS_KEY=argus-$(openssl rand -hex 6)"
  for name in POSTGRES_PASSWORD S3_SECRET_KEY JWT_ACCESS_SECRET AD_TOKEN_SECRET METRICS_TOKEN \
    BACKUP_CIPHER_PASS PAYMENT_WEBHOOK_SECRET_TR PAYMENT_WEBHOOK_SECRET_BG \
    CARGO_WEBHOOK_SECRET_TR CARGO_WEBHOOK_SECRET_BG; do
    echo "$name=$(hex)"
  done
  for name in PII_ENC_KEY_TR PII_ENC_KEY_BG PII_HMAC_KEY_TR PII_HMAC_KEY_BG \
    DIGITAL_ENC_KEY_TR DIGITAL_ENC_KEY_BG; do
    echo "$name=$(key)"
  done
} >.env
echo ".env yazıldı"
