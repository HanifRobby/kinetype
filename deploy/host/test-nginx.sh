#!/usr/bin/env bash
set -euo pipefail

image="${1:-mirror.gcr.io/library/nginx:1.24.0-alpine}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
live="$root/live/kinetype.hanifrobby.my.id"
mkdir -p "$live"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=kinetype.hanifrobby.my.id \
  -keyout "$live/privkey.pem" -out "$live/fullchain.pem" 2> /dev/null
printf 'ssl_protocols TLSv1.2 TLSv1.3;\n' > "$root/options-ssl-nginx.conf"
openssl dhparam -dsaparam -out "$root/ssl-dhparams.pem" 2048 2> /dev/null
chmod -R a+rX "$root"

failed=0
for conf in nginx-kinetype nginx-kinetype-http; do
  grep -v '\[::\]' "$here/$conf.conf" > "$root/$conf.conf"
  chmod a+r "$root/$conf.conf"
  if docker run --rm \
    -v "$root:/etc/letsencrypt:ro" \
    -v "$root/$conf.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$here/nginx-kinetype-limits.conf:/etc/nginx/conf.d/kinetype-limits.conf:ro" \
    "$image" nginx -t > "$root/out" 2>&1; then
    echo "ok   $conf.conf"
  else
    echo "FAIL $conf.conf"
    cat "$root/out"
    failed=1
  fi
done
exit "$failed"
