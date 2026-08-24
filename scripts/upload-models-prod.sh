#!/usr/bin/env bash
# models-dist/*.glb dosyalarını Convex storage'a yükler ve slug→storageId kaydeder.
# slug = dosya adı (uzantısız). `npx convex run` deploy-key ile çalışır (auth gerekmez).
# NOT: hangi deployment aktifse ona yükler (yerel dev veya prod). Prod'a çıkarken
# CONVEX_DEPLOY_KEY / prod deployment seçili şekilde yeniden çalıştır.
set -uo pipefail
cd "$(dirname "$0")/.."

ok=0; fail=0
for f in models-dist/*.glb; do
  slug=$(basename "$f" .glb)
  url=$(npx convex run --prod vehicleModels:generateUploadUrl 2>/dev/null | tr -d '"')
  if [[ -z "$url" ]]; then echo "❌ $slug: upload URL alınamadı"; fail=$((fail+1)); continue; fi
  resp=$(curl -s -X POST -H "Content-Type: model/gltf-binary" --data-binary @"$f" "$url")
  sid=$(echo "$resp" | sed -n 's/.*"storageId":"\([^"]*\)".*/\1/p')
  if [[ -z "$sid" ]]; then echo "❌ $slug: yükleme başarısız ($resp)"; fail=$((fail+1)); continue; fi
  if npx convex run --prod vehicleModels:register "{\"slug\":\"$slug\",\"storageId\":\"$sid\"}" >/dev/null 2>&1; then
    echo "✅ $slug"
    ok=$((ok+1))
  else
    echo "❌ $slug: register başarısız"; fail=$((fail+1))
  fi
done
echo "──────────────"
echo "Yüklendi: $ok | Hatalı: $fail"
