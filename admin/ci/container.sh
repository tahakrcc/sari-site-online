#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test "${GITHUB_REF:-}" = refs/heads/odev/yazilim-dogrulama
docker build --build-arg SOURCE=tested -t odev-panel:test .
export PANEL_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
id=$(docker run -d --env PANEL_PASSWORD --publish 127.0.0.1:18100:10000 odev-panel:test)
trap 'docker logs "$id" >backend/target/container.log 2>&1; docker rm -f "$id" >/dev/null' EXIT
curl --silent --show-error --fail --retry 20 --retry-delay 1 --retry-all-errors --max-time 5 \
  http://127.0.0.1:18100/api/health >backend/target/container-health.json
python3 - <<'PY'
import json,os,urllib.request
base = "http://127.0.0.1:18100"
with open("backend/target/container-health.json") as f:
    health = json.load(f)
if health != dict(status="ok",version=os.environ["GITHUB_SHA"],count=0):
    raise SystemExit("Sürüm eşleşmedi.")
with urllib.request.urlopen(base+"/", timeout=5) as response:
    if "Sarı Araba" not in response.read().decode():
        raise SystemExit("Panel açılmadı.")
data = json.dumps({"username":"demo","password":os.environ["PANEL_PASSWORD"]}).encode()
req = urllib.request.Request(base+"/api/login",data,{"Content-Type":"application/json"})
with urllib.request.urlopen(req,timeout=5) as response:
    cookie = response.headers["Set-Cookie"]
    if not all(flag in cookie for flag in ["Secure","HttpOnly","SameSite=Strict"]):
        raise SystemExit("Oturum çerezini kontrol edin.")
print("Docker test ortamı ve yönetici girişi doğrulandı.", health["version"])
PY
