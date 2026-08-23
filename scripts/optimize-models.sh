#!/usr/bin/env bash
# 48 ham Meshy glb'sini webp-1024 texture'a sıkıştırıp models-dist/<slug>.glb üretir.
# Geometri dokunulmaz (Draco yok → istemcide decoder gerekmez).
set -euo pipefail
cd "$(dirname "$0")/.."

# Ham Meshy glb'leri build boyutunu şişirmesin diye proje dışına taşındı.
# Yeniden optimize gerekirse bu klasörden okunur (bkz. ../sari-araba-ham-modeller).
SRC="../sari-araba-ham-modeller"
OUT="models-dist"
MAP="scripts/model-map.txt"
mkdir -p "$OUT"

total=0; ok=0; fail=0
while IFS='|' read -r part slug; do
  [[ -z "${part// }" || "$part" == \#* ]] && continue
  total=$((total+1))
  src=$(ls "$SRC"/*"$part"*.glb 2>/dev/null | head -1 || true)
  if [[ -z "$src" ]]; then echo "❌ KAYNAK YOK: $part ($slug)"; fail=$((fail+1)); continue; fi
  if npx --yes @gltf-transform/cli@latest optimize "$src" "$OUT/$slug.glb" \
       --compress false --texture-size 1024 --texture-compress webp >/dev/null 2>&1; then
    sz=$(ls -la "$OUT/$slug.glb" | awk '{printf "%.2f", $5/1048576}')
    echo "✅ $slug.glb  ${sz} MB"
    ok=$((ok+1))
  else
    echo "❌ SIKIŞTIRMA HATASI: $slug"; fail=$((fail+1))
  fi
done < "$MAP"

echo "──────────────"
echo "Toplam: $total | Başarılı: $ok | Hatalı: $fail"
du -sh "$OUT" 2>/dev/null | awk '{print "models-dist toplam:", $1}'
