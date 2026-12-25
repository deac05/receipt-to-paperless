#!/usr/bin/env bash
set -euo pipefail
image=$1
arch=$2
test "$(docker image inspect -f '{{.Architecture}}' "$image")" = "$arch"
docker run --rm --entrypoint sh "$image" -ec '
  test "$(id -u)" != 0
  tesseract --list-langs | grep -x eng
  pdftotext -v
  pdfinfo -v
  pdftoppm -v
'
for stack in compose.yaml portainer.yaml compose.https.yaml; do
  SCANNER_HOST=127.0.0.1 docker compose -f "$stack" config --images | grep -Fx "$image"
done
docker compose -p scanner-smoke up --no-build --pull never -d --wait --wait-timeout 60
curl -fsSL http://127.0.0.1:3000/ | grep 'Set up your scanner'
curl -fsS http://127.0.0.1:3000/auth/status | jq -e '.setup and .required and (.authenticated|not)'
docker compose -p scanner-smoke down -v
