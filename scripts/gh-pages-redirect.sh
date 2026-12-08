#!/usr/bin/env bash
# 옛 주소(https://leebong-su.github.io/toolbox/...)를 새 주소로 넘기는 gh-pages 브랜치를 만든다.
# - 사이트는 Cloudflare(https://toolbox.bun-s.com)로 옮겼다. gh-pages에는 페이지마다
#   canonical + meta refresh + location.replace만 담은 작은 HTML을 둔다
# - 페이지 목록은 dist/의 index.html에서 뽑는다. 먼저 npm run build를 돌려 둘 것
# - 도구를 새로 추가했다면 다시 돌려야 옛 주소에서도 그 도구로 넘어간다 (없는 경로는 404.html이 처리)
# 사용법: npm run deploy:gh-pages
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

NEW_ORIGIN="${NEW_ORIGIN:-https://toolbox.bun-s.com}"
OLD_BASE="${OLD_BASE:-/toolbox}"
REMOTE_URL="$(git remote get-url origin)"
REV="$(git rev-parse --short HEAD)"

[ -f dist/index.html ] || { echo "[redirect] dist/가 없어요. npm run build를 먼저 돌려 주세요." >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

page() { # $1 = 새 주소
  cat <<HTML
<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<title>주소가 바뀌었어요</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="$1">
<meta http-equiv="refresh" content="0; url=$1">
<script>location.replace("$1" + location.search + location.hash)</script>
</head><body><p>Toolbox 주소가 바뀌었어요: <a href="$1">$1</a></p></body></html>
HTML
}

count=0
while IFS= read -r f; do
  rel="${f#dist}"; rel="${rel%index.html}"        # /pdf/merge/
  mkdir -p "$TMP$rel"
  page "$NEW_ORIGIN$rel" > "$TMP${rel}index.html"
  count=$((count + 1))
done < <(find dist -name index.html | sort)

# 목록에 없는 옛 경로: /toolbox 를 떼고 새 도메인으로
cat > "$TMP/404.html" <<HTML
<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>주소가 바뀌었어요</title><meta name="robots" content="noindex">
<script>
  var p = location.pathname.replace(/^${OLD_BASE//\//\\/}(?=\/|$)/, '') || '/';
  location.replace("$NEW_ORIGIN" + p + location.search + location.hash);
</script>
</head><body><p>Toolbox 주소가 바뀌었어요: <a href="$NEW_ORIGIN/">$NEW_ORIGIN/</a></p></body></html>
HTML
touch "$TMP/.nojekyll"

cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$ROOT" config user.name)" \
    -c user.email="$(git -C "$ROOT" config user.email)" \
    commit -q -m "redirect to $NEW_ORIGIN (main@$REV)"
git push -q -f "$REMOTE_URL" gh-pages
echo "[redirect] gh-pages에 리다이렉트 ${count}쪽 push 완료 → ${NEW_ORIGIN}/"
