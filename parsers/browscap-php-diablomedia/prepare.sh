#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
comparison_dir="$(cd "$adapter_dir/../.." && pwd)"

composer install --working-dir="$adapter_dir" --no-interaction --prefer-dist --no-progress
"$comparison_dir/bin/prepare-browscap-release" compact_full_php_browscap.ini
