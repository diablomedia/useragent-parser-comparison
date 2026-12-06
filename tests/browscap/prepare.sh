#!/usr/bin/env bash
set -euo pipefail

comparison_dir="$(cd "$(dirname "$0")/../.." && pwd)"
builder="${BROWSCAP_BUILDER_CHECKOUT:-$comparison_dir/../../browscap/browscap}"
[[ -d "$builder/tests/issues" ]] || { echo "Browscap fixtures not found: $builder/tests/issues" >&2; exit 1; }
echo "Using browscap fixtures from $builder"
