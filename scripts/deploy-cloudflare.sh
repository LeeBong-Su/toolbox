#!/usr/bin/env bash
# Cloudflare Workers 배포: 루트 경로(/)용으로 빌드한 dist/를 wrangler로 올린다.
# 필요한 환경변수: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID
#   (토큰 권한: 계정 Workers 스크립트 편집, bun-s.com 영역 DNS·Workers 경로 편집)
# 사용법: npm run deploy
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SITE_URL="${SITE_URL:-https://toolbox.bun-s.com}"

if [ -n "$(git status --porcelain)" ]; then
  echo "[deploy] 주의: 커밋하지 않은 변경이 있어요. 배포본에는 포함되지만 main에는 없어요." >&2
fi

echo "[deploy] build: SITE_URL=$SITE_URL BASE_PATH=/"
SITE_URL="$SITE_URL" BASE_PATH=/ npm run build

npx wrangler deploy
echo "[deploy] 완료 → $SITE_URL/"
