#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export PANEL_RUNS="${PANEL_RUNS:-1}"
export GITHUB_SHA="${GITHUB_SHA:-$(git rev-parse HEAD)}"
export AI_MEMORY="${AI_MEMORY:-$PWD/.agent-memory}"
export OLLAMA_HOST=127.0.0.1:11571
export JENKINS_HOME
export PANEL_ROOT
tools="${PANEL_TOOLS:-$HOME/.cache/sari-jenkins}"
python3 ci/jenkins/bootstrap.py "$tools"
temp=$(mktemp -d)
JENKINS_HOME="$temp/controller"
PANEL_ROOT="$temp/source"
mkdir -p "$JENKINS_HOME/init.groovy.d" "$JENKINS_HOME/plugins" "$PANEL_ROOT" backend/target
cp "$tools"/plugins/*.jpi "$JENKINS_HOME/plugins/"
cp ci/jenkins/start.groovy "$JENKINS_HOME/init.groovy.d/"
git -C .. archive "$GITHUB_SHA" admin | tar -x -C "$PANEL_ROOT"
out="$PWD/backend/target/jenkins-$GITHUB_SHA"
mkdir -p "$out"
finish() {
  if [[ -n "${pid:-}" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  if [[ -d "$PANEL_ROOT/evidence" ]]; then cp -R "$PANEL_ROOT/evidence/." "$out/"; fi
  if [[ ! -f "$PANEL_ROOT/success" ]]; then tail -45 "$temp/controller.log"; fi
  rm -rf "$temp"
}
trap finish EXIT
java -Djenkins.install.runSetupWizard=false -Dhudson.model.UpdateCenter.never=true \
  -jar "$tools/jenkins.war" --httpListenAddress=127.0.0.1 --httpPort=0 >"$temp/controller.log" 2>&1 &
pid=$!
last=''
for ((i=0;i<1200;i++)); do
  kill -0 "$pid"
  if [[ -f "$PANEL_ROOT/success" ]]; then
    cat "$PANEL_ROOT"/evidence/*/result.txt
    echo " · $out"
    exit 0
  fi
  if [[ -f "$PANEL_ROOT/failed" ]]; then
    tail -n 60 "$PANEL_ROOT"/evidence/*/jenkins.log || true
    exit 1
  fi
  if [[ -d "$JENKINS_HOME/jobs/Sari-Araba/builds" ]]; then
    step=$(grep -h 'Pipeline.*{ (' "$JENKINS_HOME"/jobs/Sari-Araba/builds/[0-9]*/log 2>/dev/null | sed 's/.*\[Pipeline\]/[Pipeline]/' | tail -1 || true)
    if [[ "$last" != "$step" ]]; then echo "$step"; last="$step"; fi
  fi
  sleep 2
done
exit 1
