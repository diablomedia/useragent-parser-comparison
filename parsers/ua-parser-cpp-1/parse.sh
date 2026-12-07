#!/usr/bin/env bash
set -euo pipefail
adapter_dir="$(cd "$(dirname "$0")" && pwd)"
exec "$adapter_dir/build/comparison-ua-parser-cpp" "$@"
