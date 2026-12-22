#!/usr/bin/env bash
set -euo pipefail

base="${1:?usage: smoke-test.sh <base-url>}"
failed=0

check() {
  local what="$1" path="$2" status="$3" body="$4"
  local content code
  shift 4
  content="$(mktemp)"
  code="$(curl -sS -o "$content" -w '%{http_code}' "$@" "$base$path" || true)"
  if [[ "$code" != "$status" ]]; then
    echo "FAIL $what: $path gave $code, expected $status"
    failed=1
  elif ! grep -qE "$body" "$content"; then
    echo "FAIL $what: $path body does not match /$body/"
    failed=1
  else
    echo "ok   $what"
  fi
  rm -f "$content"
}

check "the API and database are up" /api/health 200 '"status":"ok"'
check "the app page is served" / 200 '<div id="root">'
check "a deep link opens the app" /sign-in 200 '<div id="root">' -H 'Accept: text/html'
check "the theme script is served" /theme-init.js 200 'dataset.theme'
check "API docs are hidden" /docs 404 ''
check "OpenAPI JSON is hidden" /openapi.json 404 ''

asset="$(curl -sS "$base/" | grep -oE '/assets/[^"]+\.js' | head -n 1 || true)"
if [[ -z "$asset" ]]; then
  echo "FAIL the app page links no hashed asset"
  failed=1
else
  check "a hashed asset is served" "$asset" 200 ''
fi
check "a missing asset is a 404" /assets/does-not-exist.js 404 ''

session="$(curl -sS "$base/api/session" || true)"
if [[ "$session" == *'"registration_requires_invite":true'* ]]; then
  check "sign-up without an invite code is refused" /api/register 403 'invite code' \
    -H 'Content-Type: application/json' \
    -d '{"username":"smoke_check","password":"smoke-check-password"}'
else
  echo "FAIL the server does not ask for an invite code, so sign-up was not tried"
  failed=1
fi

exit "$failed"
