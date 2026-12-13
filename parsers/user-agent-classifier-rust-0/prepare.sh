#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
cargo build --manifest-path "$adapter_dir/Cargo.toml" --release --locked
