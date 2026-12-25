#!/bin/sh
# Launch the scanner from an extracted release, even when double-clicked.
set -eu
cd "$(dirname "$0")"
if [ "$(uname -s)" = Darwin ]; then
  export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.docker/bin:$PATH"
  trap 'printf "\nPress Return to close. "; read -r answer || true' EXIT
fi
if ! docker compose version >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "Start Docker with Compose installed, then run this launcher again."
  exit 1
fi
image=$(docker compose config --images | head -n 1)
if ! docker image inspect "$image" >/dev/null 2>&1 && ! docker compose pull scanner; then
  echo 'Trying the prebuilt GitHub release download…'
  arch=$(docker version --format '{{.Server.Arch}}')
  download_image() (
    set -eu
    case "$arch" in amd64|arm64) ;; *) exit 1 ;; esac
    temp=$(mktemp -d) || exit 1
    trap 'rm -f "$temp/image" "$temp/sums"; rmdir "$temp"' EXIT
    url="https://github.com/deac05/receipt-to-paperless/releases/download/v${image##*:}"
    file="receipt-to-paperless-$arch.tar.gz"
    curl -fsSL --retry 2 -o "$temp/sums" "$url/SHA256SUMS" || exit 1
    curl -fsSL --retry 2 -o "$temp/image" "$url/$file" || exit 1
    if command -v sha256sum >/dev/null; then
      digest=$(sha256sum "$temp/image")
    else
      digest=$(shasum -a 256 "$temp/image") || exit 1
    fi
    grep -Fxq "${digest%% *}  $file" "$temp/sums" || exit 1
    docker load -i "$temp/image" && docker image inspect "$image" >/dev/null
  )
  if ! download_image; then
    echo 'The download failed. Building from the extracted source…'
    docker build -t "$image" .
  fi
fi
docker compose up -d --wait
echo "Open http://$(docker compose port scanner 3000) on the Docker host."
docker compose logs --no-log-prefix --tail 12 scanner | grep 'One-time scanner setup code:' | tail -1
echo "Already set up? Use your existing scanner login. See docs/setup.md for phone access."
