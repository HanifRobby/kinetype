#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/resolve-commit.sh"
a=1111111111111111111111111111111111111111
b=2222222222222222222222222222222222222222
failures=0

expect() {
  local want="$1" got code=0
  shift
  got="$(bash "$script" "$@" 2> /dev/null)" || code=$?
  if [[ "$want" == error ]]; then
    if [[ "$code" != 0 ]]; then
      echo "ok   refuses: $*"
    else
      echo "FAIL should refuse: $* (gave $got)"
      failures=$((failures + 1))
    fi
  elif [[ "$code" == 0 && "$got" == "$want" ]]; then
    echo "ok   $want for: $*"
  else
    echo "FAIL wanted $want, got '$got' (exit $code) for: $*"
    failures=$((failures + 1))
  fi
}

expect "$a" push '' "$a" "$a"
expect skip push '' "$a" "$b"
expect "$b" workflow_dispatch "$b" "$a" "$a"
expect "$b" workflow_dispatch '' "$a" "$b"
expect error workflow_dispatch abc "$a" "$a"
expect error workflow_dispatch ABCDEF0123456789ABCDEF0123456789ABCDEF01 "$a" "$a"
expect error workflow_dispatch "$a; id" "$a" "$a"
expect error pull_request '' "$a" "$a"

exit $((failures > 0))
