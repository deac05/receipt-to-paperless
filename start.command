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
generated_password=
if [ ! -e .env ] && [ -z "${APP_PASSWORD:-}" ]; then
  umask 077
  generated_password=$(od -An -N 24 -tx1 /dev/urandom | tr -d ' \n')
  [ "${#generated_password}" -eq 48 ] || { echo 'Could not generate a password.'; exit 1; }
  (set -C; printf 'APP_USERNAME=receipt\nAPP_PASSWORD=%s\n' "$generated_password" > .env)
  echo "Your scanner login was saved in .env in this folder."
fi
docker compose up -d --build --wait
echo "Receipt to Paperless is ready at http://$(docker compose port scanner 3000)"
echo "Use the scanner username and password set in .env or your environment."
if [ -n "${generated_password:-}" ]; then
  printf 'First sign-in\nUsername  receipt\nPassword  %s\n' "$generated_password"
fi
