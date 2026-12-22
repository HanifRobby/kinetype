#!/usr/bin/env bash
set -euo pipefail

event="${1:-}"
typed="${2:-}"
run_sha="${3:-}"
main_tip="${4:-}"

case "$event" in
  push)
    if [[ "$run_sha" != "$main_tip" ]]; then
      echo "skip"
      exit 0
    fi
    sha="$run_sha"
    ;;
  workflow_dispatch)
    sha="${typed:-$main_tip}"
    ;;
  *)
    echo "resolve-commit: unexpected event '$event'" >&2
    exit 1
    ;;
esac

if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "resolve-commit: '$sha' is not a full commit ID (40 lowercase hex characters)" >&2
  exit 1
fi
echo "$sha"
