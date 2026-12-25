#!/usr/bin/env bash
# Run on the publication runner after testing both native builds.
set -euo pipefail
tag="v$VERSION"
base="https://github.com/$GH_REPO"
for arch in amd64 arm64; do
  archive="receipt-to-paperless-$arch.tar.gz"
  docker load -i "$archive"
  test "$(docker image inspect -f '{{.Architecture}}' "$IMAGE:$VERSION")" = "$arch"
  docker tag "$IMAGE:$VERSION" "$IMAGE:$VERSION-$arch"
  docker push "$IMAGE:$VERSION-$arch"
  # Remove the local version tag before loading the other architecture.
  docker image rm "$IMAGE:$VERSION"
done
docker buildx imagetools create -t "$IMAGE:$VERSION" "$IMAGE:$VERSION-amd64" "$IMAGE:$VERSION-arm64"
docker buildx imagetools inspect --raw "$IMAGE:$VERSION" | jq -e '
  [.manifests[].platform | select(.os=="linux") | .architecture] | unique | sort == ["amd64","arm64"]'
if [[ "$LATEST" == true ]]; then
  docker buildx imagetools create -t "$IMAGE:latest" "$IMAGE:$VERSION"
fi
sha256sum receipt-to-paperless-*.tar.gz compose.yaml portainer.yaml compose.https.yaml > SHA256SUMS
awk -v tag="$tag" '/^## / { if (found) exit; found=($2==tag); next } found' CHANGELOG.md > notes.md
test -s notes.md
sed -i "s|(README.md#quick-start)|($base/tree/$tag#quick-start)|g" notes.md
files=(receipt-to-paperless-*.tar.gz compose.yaml portainer.yaml compose.https.yaml SHA256SUMS)
if gh release view "$tag" >/dev/null 2>&1; then
  gh release upload "$tag" "${files[@]}" --clobber
else
  gh release create "$tag" "${files[@]}" --target "$GITHUB_SHA" --title "Receipt to Paperless $tag" --notes-file notes.md
fi
# An owner must make a new GHCR package public once. Archives remain public.
if ! DOCKER_CONFIG="$(mktemp -d)" docker buildx imagetools inspect "$IMAGE:$VERSION" >/dev/null 2>&1; then
  echo "::warning::Check GHCR package visibility. The versioned image was pushed but anonymous access could not be confirmed."
fi
