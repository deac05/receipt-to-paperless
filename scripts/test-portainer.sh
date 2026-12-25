#!/usr/bin/env bash
# Disposable GitHub runner only. Do not mount a production Docker socket.
set -euo pipefail
[[ "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 1
api=http://127.0.0.1:19000/api
container=portainer-stack-test
# Preconfigure only this disposable instance using Portainer's password file.
admin_file="$RUNNER_TEMP/portainer-admin"
(umask 077 && openssl rand -hex 20 > "$admin_file")
trap 'docker rm -fv "$container" >/dev/null 2>&1 || true; rm -f "$admin_file"' EXIT
docker run --detach --name "$container" --publish 127.0.0.1:19000:9000 \
  --volume "$admin_file:/run/admin:ro" \
  --volume /var/run/docker.sock:/var/run/docker.sock \
  portainer/portainer-ce:2.45.6@sha256:5f54937b7cd8db38d917f529153ad77bdd79752fc6beef9b34b45c6ef305ab9f \
  --http-enabled --admin-password-file /run/admin
curl --retry 15 --retry-all-errors --retry-delay 1 -fsS "$api/status" >/dev/null
credentials=$(jq -cn --arg pass "$(cat "$admin_file")" '{Username:"admin",Password:$pass}')
jwt=$(curl -fsS -H 'Content-Type: application/json' -d "$credentials" "$api/auth" | jq -er .jwt)
admin() {
  curl --fail-with-body -sS -H "Authorization: Bearer $jwt" "$@"
}
endpoint=$(admin "$api/endpoints" | jq -r '.[0].Id // empty')
if [[ -z "$endpoint" ]]; then
  endpoint=$(admin -F Name=local -F EndpointCreationType=1 "$api/endpoints" | jq -er .Id)
fi
deploy() {
  local payload
  payload=$(jq -cn --arg name "$1" --rawfile file "$2" --argjson env "$3" \
    '{Name:$name,StackFileContent:$file,Env:$env}')
  admin -H 'Content-Type: application/json' -d "$payload" \
    "$api/stacks/create/standalone/string?endpointId=$endpoint" >stack-result.json || {
      jq -r '.message, .details' stack-result.json
      return 1
    }
  jq -e '.Id > 0' stack-result.json
}
deploy receipt-test portainer.yaml '[]'
curl --retry 45 --retry-all-errors --retry-delay 1 -fsS http://127.0.0.1:3000/auth/status | jq -e '.setup and (.authenticated|not)'
deploy receipt-tls compose.https.yaml '[{"name":"SCANNER_HOST","value":"127.0.0.1"}]'
# Portainer returns a stack ID before Compose has necessarily created the containers.
for attempt in {1..60}; do
  proxy=$(docker ps -aq --filter label=com.docker.compose.project=receipt-tls --filter label=com.docker.compose.service=https)
  if [[ -n "$proxy" ]] && docker cp "$proxy:/data/caddy/pki/authorities/local/root.crt" "$RUNNER_TEMP/receipt-test.crt" 2>/dev/null; then
    break
  fi
  sleep 1
done
if [[ ! -s "$RUNNER_TEMP/receipt-test.crt" ]]; then
  docker ps -a --format '{{.Names}} {{.Status}}'
  if [[ -n "$proxy" ]]; then docker logs --tail 12 "$proxy"; fi
  echo 'Portainer HTTPS stack did not issue its root certificate in time.'
  exit 1
fi
curl --retry 8 --retry-all-errors --retry-delay 1 -fsS --cacert "$RUNNER_TEMP/receipt-test.crt" https://127.0.0.1:8443/auth/status | jq -e '.setup and .required'
echo 'Portainer deployed both standalone stacks. HTTP and verified HTTPS checks passed.'
