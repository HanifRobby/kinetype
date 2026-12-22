#!/usr/bin/env bash
set -euo pipefail

base="${1:?usage: smoke-test.sh <base-url>}"
failed=0

check() {
  local what="$1" path="$2" status="$3" header="${4:-}" body="${5:-}"
  local headers content code
  headers="$(mktemp)"
  content="$(mktemp)"
  code="$(curl -sS -o "$content" -D "$headers" -w '%{http_code}' "$base$path" || true)"
  if [[ "$code" != "$status" ]]; then
    echo "FAIL $what: $path gave $code, expected $status"
    failed=1
  elif [[ -n "$header" ]] && ! grep -qiE "$header" "$headers"; then
    echo "FAIL $what: $path has no header matching /$header/"
    failed=1
  elif [[ -n "$body" ]] && ! grep -qE "$body" "$content"; then
    echo "FAIL $what: $path body does not match /$body/"
    failed=1
  else
    echo "ok   $what"
  fi
  rm -f "$headers" "$content"
}

check "the API and database are up" /api/health 200 '' '"status":"ok"'
check "the app page is served" / 200
check "a deep link opens the app" /sign-in 200
check "API docs are hidden" /docs 404
check "OpenAPI JSON is hidden" /openapi.json 404

asset="$(curl -sS "$base/" | grep -oE '/assets/[^"]+\.[a-z0-9]+"' | head -n 1 | tr -d '"' || true)"
if [[ -z "$asset" ]]; then
  echo "FAIL the app page links no hashed asset"
  failed=1
else
  check "a hashed asset is served" "$asset" 200
fi
check "a missing asset is a 404" /assets/does-not-exist.js 404

register_headers="$(mktemp)"
register_body="$(mktemp)"
register_code="$(curl -sS -o "$register_body" -D "$register_headers" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  -d '{"username":"smoke-check","password":"smoke-check-password"}' \
  "$base/api/register" || true)"
if [[ "$register_code" != 403 ]]; then
  echo "FAIL sign-up without an invite code: gave $register_code, expected 403"
  failed=1
else
  echo "ok   sign-up without an invite code is refused"
fi
rm -f "$register_headers" "$register_body"

exit "$failed"
