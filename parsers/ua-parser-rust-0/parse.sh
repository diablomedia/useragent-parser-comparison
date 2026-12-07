#!/usr/bin/env bash
set -euo pipefail
adapter_dir="$(cd "$(dirname "$0")" && pwd)"
exec "$adapter_dir/target/release/comparison-ua-parser-rust" "$@"
