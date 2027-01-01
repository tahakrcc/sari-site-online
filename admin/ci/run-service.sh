#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage="${1:?selenium, agent veya deploy}"
case "$stage" in
  selenium) port=18097 ;;
  agent) port=18098 ;;
  deploy) port=18099 ;;
  *) exit 2 ;;
esac
jar="${PANEL_JAR:-backend/target/panel.jar}"
version="${GITHUB_SHA:-local}"
base="http://127.0.0.1:$port"
mkdir -p backend/target
java -Dport="$port" -Ddb="jdbc:h2:mem:$stage" -jar "$jar" > "backend/target/$stage.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for i in {1..60}; do
  if ! kill -0 "$pid" 2>/dev/null; then cat "backend/target/$stage.log"; exit 1; fi
  if curl -fs "$base/api/health" > "backend/target/$stage-health.json"; then break; fi
  sleep 0.25
done
kill -0 "$pid"
python3 - "$version" "backend/target/$stage-health.json" <<'PY'
import sys,json
with open(sys.argv[2]) as f:
    data=json.load(f)
if data != {"version":sys.argv[1],"status":"ok","count":0}:
    raise SystemExit(data)
print(data)
PY
case "$stage" in
  selenium)
    driver=()
    if command -v chromedriver >/dev/null; then
      driver+=("-Dwebdriver.chrome.driver=$(command -v chromedriver)")
    fi
    mvn "${driver[@]}" -B -ntp -f backend/pom.xml -Dtest=PanelE2E -Dpanel.port="$port" surefire:test ;;
  agent) python3 -B ci/agent.py ;;
  deploy)
    curl -fsS "$base/" | grep -q 'Sarı Araba'
    test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/campaigns")" = 401
    echo "Test sürümü doğrulandı: $version" ;;
esac
