#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
"$adapter_dir/../_shared/prepare-uap-core.sh" "$adapter_dir/data/uap-core"
cargo build --manifest-path "$adapter_dir/Cargo.toml" --release --locked
