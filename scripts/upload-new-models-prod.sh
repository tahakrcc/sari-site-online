#!/usr/bin/env bash
# Yalnızca 2026-09 eklenen 34 yeni modeli PROD Convex storage'a yükler (eskileri atlar).
# honva-civik dahil (prod'daki eski civic'i yeni dosyayla değiştirir).
set -uo pipefail
cd "$(dirname "$0")/.."

SLUGS=(
  aurin-rs7 bmv-m4 bugarti-charon chevron-impalo-67 sitron-c3 dacyo-dustor
  dodgo-charjer-70 ferroni-458 ferroni-f8 forde-mustan-69 harvin-roadking
  honva-cbr1000 honva-civik jipp-wranglor kya-sportag lamborni-aventor
  lamborni-huraco landrovor-defendor minor-coopor minor-coopor-s masero-gibli
  mersoo-g63 mersoo-sl63 mersoo-s680 mitsuba-l200 nisson-kaskay pejo-206
  pejo-301 rangerovor-sport skodo-oktavo tovas-sahin volksberg-passot
  volvi-s60 volvi-xc60
)

ok=0; fail=0
for s in "${SLUGS[@]}"; do
  f="models-dist/$s.glb"
  if [[ ! -f "$f" ]]; then echo "❌ $s: dosya yok"; fail=$((fail+1)); continue; fi
  url=$(npx convex run --prod vehicleModels:generateUploadUrl 2>/dev/null | tr -d '"')
  if [[ -z "$url" ]]; then echo "❌ $s: upload URL yok"; fail=$((fail+1)); continue; fi
  resp=$(curl -s -X POST -H "Content-Type: model/gltf-binary" --data-binary @"$f" "$url")
  sid=$(echo "$resp" | sed -n 's/.*"storageId":"\([^"]*\)".*/\1/p')
  if [[ -z "$sid" ]]; then echo "❌ $s: yükleme başarısız"; fail=$((fail+1)); continue; fi
  if npx convex run --prod vehicleModels:register "{\"slug\":\"$s\",\"storageId\":\"$sid\"}" >/dev/null 2>&1; then
    echo "✅ $s"; ok=$((ok+1))
  else
    echo "❌ $s: register başarısız"; fail=$((fail+1))
  fi
done
echo "──────────────"
echo "Yüklendi: $ok | Hatalı: $fail (beklenen: 34 / 0)"
