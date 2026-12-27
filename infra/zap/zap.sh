#!/usr/bin/env bash
# OWASP ZAP taraması (Faz 9h-2, ADR-0080). Çalışan compose yığınına karşı:
#   infra/zap/zap.sh baseline [çıktı-klasörü]   pasif tarama (CI'da her PR)
#   infra/zap/zap.sh full [çıktı-klasörü]       aktif saldırı taraması (yalnızca yerel)
# ZAP_SCAN_MINUTES aktif tarama süresini sınırlar (hedef başına, varsayılan 20).
# ZAP_ONLY="web-tr admin" yalnızca adı verilen hedefleri tarar.
# Aktif taramada ZAP_COOKIE_WEB / ZAP_COOKIE_ADMIN verilirse girişli tarar (Cookie başlığı).
# Orta ve yüksek riskli bulgu, infra/zap/accepted.tsv'de gerekçesiyle yoksa çıkış kodu 1.
set -euo pipefail

mode=${1:-baseline}
out=${2:-zap-report}
here=$(cd "$(dirname "$0")" && pwd)
image=ghcr.io/zaproxy/zaproxy:2.17.1@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c

case "$mode" in
  baseline) script=zap-baseline.py; minutes=2 ;;
  # Aktif tarama süre sınırlı: ZAP her isteği kendi veritabanına yazar; sınırsız taramada web'in
  # geniş adres uzayı (3 dil, kategori, filtre) Docker diskini doldurur.
  full) script=zap-full-scan.py; minutes=3
    limits="-config scanner.maxScanDurationInMins=${ZAP_SCAN_MINUTES:-20} -config scanner.maxRuleDurationInMins=2"
    # ZAP'ın oturum veritabanı Docker diski yerine çıktı klasöründe (hedef başına onlarca GB olabilir).
    home=1 ;;
  *) echo "kullanım: $0 baseline|full [çıktı]" >&2; exit 2 ;;
esac

mkdir -p "$out"
chmod 777 "$out"
out=$(cd "$out" && pwd)

# ad|adres|çerez değişkeni
targets=(
  "web-tr|http://localhost:3000/tr|ZAP_COOKIE_WEB"
  "web-bg|http://bg.localhost:3000/bg|ZAP_COOKIE_WEB"
  "admin|http://localhost:3001/tr/login|ZAP_COOKIE_ADMIN"
  "api|http://localhost:4000/v1/categories|"
)

# ad, adres, çerez değişkeni
scan() {
  local name=$1 url=$2 cookie_var=$3 zap_options cookie volumes extra
  zap_options=${limits:-}
  cookie=${cookie_var:+${!cookie_var:-}}
  if [[ -n "$cookie" ]]; then
    # Her isteğe oturum çerezi eklenir (ZAP replacer); değer rapora yazılmaz.
    zap_options+=" -config replacer.full_list(0).description=session \
-config replacer.full_list(0).enabled=true -config replacer.full_list(0).matchtype=REQ_HEADER \
-config replacer.full_list(0).matchstr=Cookie -config replacer.full_list(0).regex=false \
-config replacer.full_list(0).replacement=$cookie"
  fi
  volumes=(-v "$out:/zap/wrk:rw")
  if [[ -n "${home:-}" ]]; then
    rm -rf "$out/.zap-$name" && mkdir -p "$out/.zap-$name" && chmod 777 "$out/.zap-$name"
    volumes+=(-v "$out/.zap-$name:/home/zap/.ZAP:rw")
  fi
  extra=()
  if [[ -n "$zap_options" ]]; then extra=(-z "$zap_options"); fi
  echo "::group::ZAP $mode $name ($url)"
  # Çıkış kodu burada yok sayılır: karar aşağıda kabul listesine göre verilir.
  docker run --rm --network host --add-host bg.localhost:127.0.0.1 \
    "${volumes[@]}" "$image" \
    "$script" -t "$url" -m "$minutes" -I -J "$name.json" -r "$name.html" ${extra[@]+"${extra[@]}"} || true
  if [[ -n "${home:-}" ]]; then rm -rf "$out/.zap-$name"; fi
  echo "::endgroup::"
}

names=()
for entry in "${targets[@]}"; do
  IFS='|' read -r name url cookie_var <<<"$entry"
  if [[ -n "${ZAP_ONLY:-}" && " $ZAP_ONLY " != *" $name "* ]]; then continue; fi
  names+=("$name")
  rm -f "$out/$name.json"
  if [[ "$mode" == baseline ]]; then
    # Pasif taramada süreyi ZAP'ın kendi işi belirler (web başına ~11 dk): hedefler aynı anda.
    scan "$name" "$url" "$cookie_var" >"$out/$name.log" 2>&1 &
  else
    scan "$name" "$url" "$cookie_var"
  fi
done
wait
for name in "${names[@]}"; do
  if [[ "$mode" == baseline ]]; then cat "$out/$name.log"; fi
  # Yarıda kalan tarama "bulgu yok" sayılmasın.
  if [[ ! -s "$out/$name.json" ]]; then
    echo "$name taranamadı: rapor yok" >&2
    exit 1
  fi
done

node "$here/check.mjs" "$here/accepted.tsv" "$out"/*.json
