#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
composer install --working-dir="$adapter_dir" --no-interaction --prefer-dist --no-progress
