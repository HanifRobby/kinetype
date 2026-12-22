#!/usr/bin/env bash
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/kinetype-deploy"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"

cat > "$work/bin/docker" <<'EOF'
#!/usr/bin/env bash
pwd >> "$PWD_LOG"
echo "$*" >> "$LOG"
if [[ -n "${FAIL_ON:-}" && "$*" == *"$FAIL_ON"* ]]; then exit 1; fi
case "$1" in
  create) echo fake-container ;;
  cp) printf 'name: kinetype\n' > "$3" ;;
  login) cat > "$DOCKER_CONFIG/config.json" ;;
  image) [[ "$2" == ls && -f "${IMAGES:-}" ]] && grep -F "$5:" "$IMAGES" || true ;;
esac
EOF

cat > "$work/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >> "$LOG"
exit "${CURL_EXIT:-0}"
EOF
chmod +x "$work/bin/docker" "$work/bin/curl"

mkdir "$work/tmp" "$work/other"
export PATH="$work/bin:$PATH" LOG="$work/log" PWD_LOG="$work/pwd" TMPDIR="$work/tmp"
sha=0123456789abcdef0123456789abcdef01234567
old=89abcdef0123456789abcdef0123456789abcdef
failures=0

fresh() {
  rm -rf "$work/srv" && mkdir -p "$work/srv"
  export KINETYPE_DIR="$work/srv"
  : > "$LOG"
  : > "$PWD_LOG"
}

fail() {
  echo "FAIL $1"
  failures=$((failures + 1))
}

run_ssh() {
  code=0
  (cd "$work/other" && printf '%s' "${2:-token}" | SSH_ORIGINAL_COMMAND="$1" bash "$script") > "$work/out" 2>&1 || code=$?
}

run_on_server() {
  code=0
  (cd "$work/other" && bash "$script" "$@") > "$work/out" 2>&1 || code=$?
}

refused() {
  fresh
  run_ssh "$1"
  if [[ "$code" != 2 ]]; then fail "'$1' should be refused (exit 2), got $code"; return; fi
  if [[ -s "$LOG" ]]; then fail "'$1' was refused but still ran: $(cat "$LOG")"; return; fi
  echo "ok   refuses '$1'"
}

refused ''
refused 'deploy'
refused 'deploy abc HanifRobby'
refused "deploy $sha"
refused "deploy $sha HanifRobby extra"
refused "deploy $sha; rm -rf / HanifRobby"
refused "deploy ${sha^^} HanifRobby"
refused "deploy $sha bad/user"
refused "deploy $sha HanifRobby\$(id)"
refused "deploy $sha -x"
refused "deploy $sha HanifRobby --privileged"
refused 'rollback'
refused 'shell'

fresh
run_ssh "deploy $sha HanifRobby" secret-token
expected=(
  "login ghcr.io -u HanifRobby --password-stdin"
  "pull --quiet ghcr.io/hanifrobby/kinetype:$sha"
  "create ghcr.io/hanifrobby/kinetype:$sha"
  "run --rm kinetype kinetype-migrate"
  "up -d --wait"
  "curl "
)
if [[ "$code" != 0 ]]; then
  fail "a good deploy exited $code: $(cat "$work/out")"
else
  before=$failures
  line=0
  for want in "${expected[@]}"; do
    found="$(grep -nF -- "$want" "$LOG" | head -n 1 | cut -d: -f1 || true)"
    if [[ -z "$found" || "$found" -le "$line" ]]; then fail "deploy did not run '$want' in order"; break; fi
    line="$found"
  done
  [[ "$(cat "$KINETYPE_DIR/current")" == "$sha" ]] || fail "current should be the new commit"
  grep -qx "KINETYPE_TAG=$sha" "$KINETYPE_DIR/.env" || fail ".env should name the new commit"
  [[ -f "$KINETYPE_DIR/compose.yml" ]] || fail "compose.yml should be copied out of the image"
  if [[ ! -s "$PWD_LOG" ]] || grep -vxFq "$KINETYPE_DIR" "$PWD_LOG"; then fail "deploy ran docker outside $KINETYPE_DIR"; fi
  if grep -q secret-token "$LOG" "$work/out"; then fail "the registry token was printed or passed as an argument"; fi
  if [[ -n "$(ls -A "$TMPDIR")" ]]; then fail "the registry login was left on the server"; fi
  ((failures > before)) || echo "ok   deploys a commit"
fi

fresh
echo "$old" > "$KINETYPE_DIR/current"
FAIL_ON=kinetype-migrate run_ssh "deploy $sha HanifRobby"
if [[ "$code" != 1 ]]; then fail "failed migrations should exit 1, got $code"
elif grep -q "up -d" "$LOG"; then fail "failed migrations still started containers"
elif [[ "$(cat "$KINETYPE_DIR/current")" != "$old" ]]; then fail "failed migrations changed current"
elif ! grep -qx "KINETYPE_TAG=$old" "$KINETYPE_DIR/.env"; then fail "failed migrations should leave .env on the running commit"
else echo "ok   keeps the running version when migrations fail"; fi

fresh
echo "$old" > "$KINETYPE_DIR/current"
CURL_EXIT=22 run_ssh "deploy $sha HanifRobby"
if [[ "$code" != 1 ]]; then fail "an unhealthy deploy should exit 1, got $code"
elif ! grep -qF "create ghcr.io/hanifrobby/kinetype:$old" "$LOG"; then fail "an unhealthy deploy should bring back the previous commit"
elif [[ "$(cat "$KINETYPE_DIR/current")" != "$old" ]]; then fail "an unhealthy deploy changed current"
else echo "ok   brings back the previous version when the new one is unhealthy"; fi

fresh
CURL_EXIT=22 run_ssh "deploy $sha HanifRobby"
if [[ "$code" != 1 ]]; then fail "an unhealthy first deploy should exit 1, got $code"
elif ! grep -q " down" "$LOG"; then fail "an unhealthy first deploy should stop the containers"
elif [[ -e "$KINETYPE_DIR/current" ]]; then fail "an unhealthy first deploy wrote current"
else echo "ok   stops an unhealthy first deploy"; fi

fresh
FAIL_ON='login ' run_ssh "deploy $sha HanifRobby" secret-token
if [[ "$code" == 0 ]]; then fail "a refused registry login should fail"
elif [[ -n "$(ls -A "$TMPDIR")" ]]; then fail "a refused registry login left files on the server"
elif grep -qE 'create|up -d' "$LOG"; then fail "a refused registry login still changed the version"
else echo "ok   stops when the registry refuses the login"; fi

fresh
printf '' > "$work/empty"
code=0
SSH_ORIGINAL_COMMAND="deploy $sha HanifRobby" bash "$script" < "$work/empty" > "$work/out" 2>&1 || code=$?
if [[ "$code" != 2 || -s "$LOG" ]]; then fail "a deploy without a token should be refused"
else echo "ok   refuses a deploy without a token"; fi

fresh
run_on_server rollback
if [[ "$code" != 1 || -s "$LOG" ]]; then fail "a rollback without a previous version should stop"
else echo "ok   stops a rollback without a previous version"; fi

ready_to_roll_back() {
  fresh
  echo "$sha" > "$KINETYPE_DIR/current"
  echo "$old" > "$KINETYPE_DIR/previous"
}

ready_to_roll_back
run_on_server rollback
if [[ "$code" != 0 ]]; then fail "a rollback exited $code: $(cat "$work/out")"
elif [[ "$(cat "$KINETYPE_DIR/current")" != "$old" || "$(cat "$KINETYPE_DIR/previous")" != "$sha" ]]; then
  fail "a rollback should swap current and previous"
elif ! grep -qx "KINETYPE_TAG=$old" "$KINETYPE_DIR/.env"; then fail "a rollback should select the previous commit"
elif grep -q kinetype-migrate "$LOG"; then fail "a rollback should not migrate"
elif [[ ! -s "$PWD_LOG" ]] || grep -vxFq "$KINETYPE_DIR" "$PWD_LOG"; then fail "a rollback should run docker in $KINETYPE_DIR"
else echo "ok   rolls back"; fi

ready_to_roll_back
FAIL_ON="create ghcr.io/hanifrobby/kinetype:$old" run_on_server rollback
if [[ "$code" != 1 ]]; then fail "a rollback that cannot read the image should exit 1, got $code"
elif [[ "$(cat "$KINETYPE_DIR/current")" != "$sha" ]]; then fail "a failed rollback changed current"
elif ! grep -qx "KINETYPE_TAG=$sha" "$KINETYPE_DIR/.env"; then fail "a failed rollback should select the running commit again"
else echo "ok   keeps the running version when a rollback fails"; fi

fresh
history=()
for number in 1 2 3 4 5 6; do history+=("$(printf '%040d' "$number")"); done
printf '%s\n' "${history[@]}" > "$KINETYPE_DIR/deployed"
echo "${history[5]}" > "$KINETYPE_DIR/current"
export IMAGES="$work/images"
never_deployed=abababababababababababababababababababab
printf 'ghcr.io/hanifrobby/kinetype:%s\n' "${history[@]}" "$sha" "$never_deployed" > "$IMAGES"
run_ssh "deploy $sha HanifRobby"
removed="$(grep '^image rm' "$LOG" | sed 's/.*://' | tr '\n' ' ' || true)"
if [[ "$code" != 0 ]]; then fail "a deploy with history exited $code: $(cat "$work/out")"
elif [[ "$removed" != "${history[0]} ${history[1]} " ]]; then fail "clean-up removed '$removed'"
else echo "ok   removes only old deployed images"; fi
unset IMAGES

exit $((failures > 0))
