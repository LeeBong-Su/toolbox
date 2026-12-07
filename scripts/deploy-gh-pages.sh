#!/usr/bin/env bash
# GitHub Pages 배포: 하위 경로(/toolbox)용으로 빌드한 dist/를 gh-pages 브랜치에 강제 push한다.
# - gh-pages 브랜치는 빌드 결과만 담는다 (매번 새로 만들어서 이력 없이 덮어씀)
# - Pages 설정: Settings → Pages → Deploy from a branch → gh-pages / (root)
# 사용법: npm run deploy   (다른 주소면 SITE_URL, BASE_PATH 환경변수로 바꿈)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SITE_URL="${SITE_URL:-https://leebong-su.github.io}"
BASE_PATH="${BASE_PATH:-/toolbox}"
REMOTE_URL="$(git remote get-url origin)"
REV="$(git rev-parse --short HEAD)"

# 커밋 안 된 변경이 있으면 배포 내용과 main이 어긋나니 알려 준다
if [ -n "$(git status --porcelain)" ]; then
  echo "[deploy] 주의: 커밋하지 않은 변경이 있어요. 배포본에는 포함되지만 main에는 없어요." >&2
fi

echo "[deploy] build: SITE_URL=$SITE_URL BASE_PATH=$BASE_PATH"
SITE_URL="$SITE_URL" BASE_PATH="$BASE_PATH" npm run build

# _astro/처럼 밑줄로 시작하는 폴더를 Jekyll이 지우지 않게 끈다
touch dist/.nojekyll

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -r dist/. "$TMP/"

cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$ROOT" config user.name)" \
    -c user.email="$(git -C "$ROOT" config user.email)" \
    commit -q -m "deploy: main@$REV"
git push -q -f "$REMOTE_URL" gh-pages
echo "[deploy] gh-pages에 push 완료 (main@$REV) → ${SITE_URL}${BASE_PATH}/"
