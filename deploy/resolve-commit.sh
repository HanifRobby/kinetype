#!/usr/bin/env bash
set -euo pipefail

event="${1:-}"
from_ci="${2:-}"
typed="${3:-}"
run_sha="${4:-}"
main_tip="${5:-}"

case "$event" in
  workflow_run)
    if [[ "$from_ci" != "$main_tip" ]]; then
      echo "skip"
      exit 0
    fi
    sha="$from_ci"
    ;;
  workflow_dispatch)
    sha="${typed:-$run_sha}"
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
